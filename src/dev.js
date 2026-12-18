// The dev toolkit: a panel of cheats and shortcuts, a live readout, hotkeys, and the same commands
// on the console as `MEGALOCK.dev`. It is off unless the page is opened with ?dev in the address
// (or `MEGALOCK.dev.enable()` was once called in this browser), so a player never meets it.
//
// The game itself reads only `game.cheats` and `game.timeScale`; everything else here drives the
// game through the methods it already has. Every command returns true if it did something and
// leaves a line saying what in `dev.msg`. A run a command or cheat has touched is marked
// `run.dev` and is kept out of the saved records and shards (see `voids`).

import * as THREE from 'three';
import { GAME, threatOf } from './config.js';
import { World, THEMES } from './world.js';
import { ENEMY_TYPES, AFFIXES, BOSSES } from './enemies.js';
import { WEAPONS, WEAPON_BY_ID, EVOLUTIONS, EVO_LEVEL, makeWeapon, evolveWeapon, rollWeaponUpgrade, weaponName } from './weapons.js';
import { CHARACTERS, CHARACTER_BY_ID, TOMES, TOME_BY_ID, ITEMS, ITEM_BY_ID, RARITIES, xpForLevel } from './data.js';
import { heroUnlocked } from './meta.js';
import { clamp, fmtTime } from './util.js';

const PREF_KEY = 'megalock.dev';
const FLY_SPEED = 22; // m/s in noclip; three times that with dash held

/** What the game reads. `key` is the hotkey that flips it during play. */
export const CHEATS = [
  { id: 'god', label: 'God mode', key: 'F3', tip: 'Nothing hurts the hero.' },
  { id: 'stamina', label: 'Endless stamina', tip: 'The stamina bars never empty.' },
  { id: 'cooldown', label: 'No ability cooldown', tip: 'The hero ability is always ready.' },
  { id: 'oneHit', label: 'One-hit kills', tip: 'Any hit on an enemy kills it, bosses included.' },
  { id: 'noSpawn', label: 'No spawns', tip: 'The spawn director stops: no horde, no swarms, no elites, no final swarm.' },
  { id: 'freeze', label: 'Freeze enemies', tip: 'Enemies stand still and do not attack. They can still be hit.' },
  { id: 'noclip', label: 'Noclip', key: 'F4', tip: 'Fly through everything along the camera. Jump rises, crouch sinks, dash is faster.' },
];
const CHEAT_BY_ID = Object.fromEntries(CHEATS.map((c) => [c.id, c]));

/** A fresh `game.cheats`: every switch off. */
export function newCheats() {
  return Object.fromEntries(CHEATS.map((c) => [c.id, false]));
}

const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4, 8];
const POWERS = ['magnet', 'blast', 'tonic', 'frenzy', 'heart'];
// what `place` can put down; 'prize' is a chest that costs nothing and offers three items
const PLACEABLE = { chest: 'Chest (costs gold)', prize: 'Prize chest', charge: 'Rally shrine', magnet: 'Magnet shrine', greed: 'Gilded idol', challenge: 'Challenge shrine', idol: 'Old idol', peddler: 'Peddler', statue: 'Golden statue' };
const PLACE_NAMES = { chest: 'Chest', charge: 'Rally shrine', magnet: 'Magnet shrine', greed: 'Gilded idol', challenge: 'Challenge shrine', idol: 'Old idol', peddler: 'Peddler', gate: 'Boss gate', statue: 'Golden statue' };
const VIEW = [
  { id: 'overlay', label: 'Readout', key: 'F2', tip: 'Frame times, draw calls, counts, position and difficulty, top left during play.' },
  { id: 'boxes', label: 'Collision boxes', tip: 'Outlines every collision box, the bounce pads and the edge of the map.' },
  { id: 'nohud', label: 'Hide the HUD', tip: 'For clean screenshots.' },
];

const HOTKEYS = {
  Backquote: (d) => d.toggle(),
  F2: (d) => d.pref('overlay'),
  F3: (d) => d.cheat('god'),
  F4: (d) => d.cheat('noclip'),
  F6: (d) => d.killAll(),
  F7: (d) => d.levels(1),
  F8: (d) => d.speed(d.g.timeScale === 0.25 ? 1 : 0.25),
  F9: (d) => d.speed(d.g.timeScale === 4 ? 1 : 4),
};

/**
 * One physics tick of noclip flight, in place of `PlayerController.step`. Forward and back follow
 * the camera, pitch included; strafing stays level; `inp.jump` rises and `inp.crouch` sinks;
 * `inp.fast` triples the speed. Nothing collides. The position stays inside the heightfield.
 */
export function noclipStep(pc, inp, pitch, dt, speed = FLY_SPEED) {
  const p = pc.pos;
  const v = pc.vel;
  pc.prevPos.x = p.x;
  pc.prevPos.y = p.y;
  pc.prevPos.z = p.z;
  const sy = Math.sin(inp.yaw);
  const cy = Math.cos(inp.yaw);
  const cp = Math.cos(pitch);
  const dx = -sy * cp * inp.mz + cy * inp.mx;
  const dy = Math.sin(pitch) * inp.mz + (inp.jump ? 1 : 0) - (inp.crouch ? 1 : 0);
  const dz = -cy * cp * inp.mz - sy * inp.mx;
  const len = Math.hypot(dx, dy, dz);
  const k = len > 0.01 ? (speed * (inp.fast ? 3 : 1)) / len : 0;
  v.x = dx * k;
  v.y = dy * k;
  v.z = dz * k;
  // a ring (Halo World) has no end to fly off round it, only its two sides
  const lim = pc.world && pc.world.ring ? pc.world.ZH - 1 : GAME.WORLD_HALF - 1;
  p.x = pc.world && pc.world.ring ? p.x + v.x * dt : clamp(p.x + v.x * dt, -lim, lim);
  p.y += v.y * dt;
  p.z = clamp(p.z + v.z * dt, -lim, lim);
  pc.onGround = false;
  pc.sliding = false;
  pc.airTime = 1; // long past the coyote window: leaving noclip does not hand out a free ground jump
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const opts = (list, value, label) => list.map((o) => `<option value="${esc(value(o))}">${esc(label(o))}</option>`).join('');

export class DevTools {
  constructor(game, saveKey = 'megalock.v1') {
    this.g = game;
    this.saveKey = saveKey;
    this.on = false; // switched on at all
    this.open = false; // the panel is showing
    this.msg = '';
    this.ok = true;
    this.prefs = { keep: false, overlay: true, boxes: false, nohud: false, countRuns: false, cheats: {} };
    this.el = null;
    this.over = null;
    this.boxMesh = null;
    this.boxWorld = null;
    this.hist = new Float32Array(120); // recent frame times, ms
    this.hi = 0;
    this.acc = 0;
    this.sim = 0;
    this.draw = 0;
    this.calls = 0;
    this.tris = 0;
    this.loadPrefs();
    const asked = typeof location !== 'undefined' && /[?&]dev\b/.test(location.search || '');
    if (asked || this.prefs.keep) this.enable(this.prefs.keep);
  }

  // ---------------------------------------------------------------- on / off

  loadPrefs() {
    try {
      const d = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
      if (d && typeof d === 'object') for (const k in this.prefs) if (typeof d[k] === typeof this.prefs[k]) this.prefs[k] = d[k];
    } catch (e) {
      /* no storage: the toolkit still works, it just forgets */
    }
  }

  savePrefs() {
    if (!this.on) return;
    this.prefs.cheats = { ...this.g.cheats };
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(this.prefs));
    } catch (e) {
      /* ignore */
    }
  }

  /**
   * Switch the toolkit on. With `keep` it stays on in this browser without ?dev in the address.
   * The cheats that were on last time come back on, and the tag in the corner says which.
   */
  enable(keep = true) {
    if (typeof document === 'undefined') return false;
    this.prefs.keep = !!keep;
    if (!this.on) {
      this.on = true;
      for (const c of CHEATS) this.g.cheats[c.id] = this.prefs.cheats[c.id] === true;
      this.g.renderer.info.autoReset = false; // count a whole frame's draw calls, not just its last pass
      this.build();
      this.applyView();
    }
    this.savePrefs();
    this.refresh();
    return true;
  }

  /** Switch everything off and forget `keep`. The page is as if the toolkit was never there. */
  disable() {
    if (!this.on) return false;
    if (this.open) this.close();
    for (const c of CHEATS) this.g.cheats[c.id] = false;
    this.g.timeScale = 1;
    this.prefs.keep = false;
    this.savePrefs();
    this.on = false;
    this.dropBoxes();
    document.body.classList.remove('dev-nohud');
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.g.renderer.domElement.removeEventListener('click', this.onCanvas);
    this.g.renderer.info.autoReset = true;
    for (const n of [this.el, this.over, this.css]) n.remove();
    this.el = this.over = this.css = null;
    return true;
  }

  /** Should this run stay out of the saved records and pay no shards? */
  voids(run) {
    return !!run.dev && !this.prefs.countRuns;
  }

  // ---------------------------------------------------------------- plumbing

  /** Record what a command did. Shown in the panel, or as a toast when a hotkey was used in play. */
  say(msg, ok = true) {
    this.msg = msg;
    this.ok = ok;
    const g = this.g;
    if (this.el) {
      const m = this.el.querySelector('#dv-msg');
      m.textContent = msg;
      m.classList.toggle('bad', !ok);
    }
    if (this.on && !this.open && g.state === 'play') g.ui.toast(`Dev: ${msg}`, ok ? '#ff7ad9' : '#ff8a8a');
    return ok;
  }

  /** True while there is a run to work on; otherwise says so. */
  need() {
    return this.g.state !== 'title' || this.say('Start a run first.', false);
  }

  /** Mark the run as one the toolkit has had a hand in. */
  touch() {
    this.g.run.dev = true;
  }

  /** After the build changed: recompute the stat sheet and redraw the slots. */
  rebuilt() {
    const g = this.g;
    this.touch();
    g.applyStats();
    g.ui.buildBar();
    this.refresh();
  }

  /** Is any cheat on, or the game speed changed? */
  armed() {
    const c = this.g.cheats;
    for (const k in c) if (c[k]) return true;
    return this.g.timeScale !== 1;
  }

  /** Names of what is switched on right now, for the corner tag. */
  active() {
    const g = this.g;
    const out = CHEATS.filter((c) => g.cheats[c.id]).map((c) => c.label.toLowerCase());
    if (g.timeScale !== 1) out.push(`×${g.timeScale} speed`);
    return out;
  }

  /** A point `dist` metres in front of the camera, kept inside the map. */
  ahead(dist, spread = 0) {
    const g = this.g;
    const a = g.cam.yaw + (Math.random() - 0.5) * spread;
    const at = { x: g.pc.pos.x - Math.sin(a) * dist, z: g.pc.pos.z - Math.cos(a) * dist };
    g.world.confine(at, null, 3);
    return at;
  }

  // ---------------------------------------------------------------- cheats and time

  /** Flip a cheat, or set it with `on`. Ids are in CHEATS. */
  cheat(id, on) {
    const g = this.g;
    const def = CHEAT_BY_ID[id];
    if (!def) return this.say(`No cheat called "${id}".`, false);
    const v = on === undefined ? !g.cheats[id] : !!on;
    if (id === 'noclip' && v !== g.cheats.noclip) this.noclipChanged(v);
    g.cheats[id] = v;
    this.savePrefs();
    this.refresh();
    return this.say(`${def.label} ${v ? 'on' : 'off'}`);
  }

  noclipChanged(on) {
    const g = this.g;
    const pc = g.pc;
    const p = pc.pos;
    if (on) {
      pc.mantle = null;
      pc.dashT = -1;
      pc.dashJumpWindow = false;
      pc.sliding = false;
      pc.onGround = false;
      return;
    }
    // back to physics: stop dead, and climb out of whatever the flight ended inside
    pc.vel.x = pc.vel.y = pc.vel.z = 0;
    const w = g.world;
    if (p.y < w.heightAt(p.x, p.z) || w.pointInBox(p.x, p.y + 0.9, p.z, 0.4)) p.y = w.surfaceAt(p.x, p.z) + 0.1;
    pc.prevPos.y = p.y;
  }

  /** Game speed: 1 is normal, 0.25 slow motion, 4 fast forward. */
  speed(x) {
    const v = Number(x);
    if (!Number.isFinite(v) || v <= 0) return this.say('Speed must be a number above zero.', false);
    this.g.timeScale = clamp(v, 0.05, 16);
    this.refresh();
    return this.say(`Game speed ×${this.g.timeScale}`);
  }

  /** With the panel open in a run: advance the game by one sixtieth of a second. */
  step() {
    const g = this.g;
    if (g.state !== 'dev') return this.say('Open the panel during play to step frame by frame.', false);
    g.input.clearEdges();
    g.state = 'play';
    g.step(1 / 60);
    if (g.state === 'play') g.state = 'dev'; // anything else: the step opened a card screen or ended the run
    this.refresh();
    return this.say(`Stepped to ${g.runTime.toFixed(2)} s`);
  }

  /** Set the stage clock, in seconds since the stage began. The final swarm starts at GAME.STAGE_TIME. */
  clock(sec) {
    const g = this.g;
    if (!this.need()) return false;
    if (g.practice) return this.say('The practice course has no clock.', false);
    g.stageTime = Math.max(0, Number(sec) || 0);
    if (g.stageTime < GAME.STAGE_TIME) g.director.finalSwarm = false;
    this.touch();
    return this.say(`Stage clock at ${fmtTime(g.stageTime)} of ${fmtTime(GAME.STAGE_TIME)}`);
  }

  // ---------------------------------------------------------------- hero

  heal() {
    const g = this.g;
    if (!this.need()) return false;
    g.hp = g.stats.maxHp;
    g.shield = g.stats.shield;
    this.touch();
    return this.say('Health and shield filled');
  }

  gold(n = 500) {
    const g = this.g;
    if (!this.need()) return false;
    g.gold = Math.max(0, g.gold + n);
    this.touch();
    return this.say(`${n >= 0 ? '+' : ''}${n} gold`);
  }

  /**
   * Gain `n` levels. Normally the cards for each wait in the tray, as if the XP had been earned;
   * with `auto` a random card is taken for each on the spot, which is the quick way to a late build.
   */
  levels(n = 1, auto = false) {
    const g = this.g;
    if (!this.need()) return false;
    n = clamp(Math.round(n), 1, 200);
    for (let i = 0; i < n; i++) {
      g.level++;
      g.xpNeed = xpForLevel(g.level);
      if (!auto) {
        g.pendingLevels++;
        continue;
      }
      g.applyStats();
      const offers = g.makeOffers();
      if (offers.length) offers[Math.floor(Math.random() * offers.length)].apply();
    }
    this.rebuilt();
    return this.say(auto ? `+${n} levels, cards picked at random: now level ${g.level}` : `+${n} level${n > 1 ? 's' : ''}: the cards are in the tray`);
  }

  /** Land a killing blow on the hero, past god mode, evasion and armour: for testing revives and the end screen. */
  die() {
    const g = this.g;
    if (g.state !== 'play' && g.state !== 'dev') return this.say('Only while a run is being played.', false);
    const was = g.state;
    const keep = { god: g.cheats.god, evasion: g.stats.evasion };
    g.cheats.god = false;
    g.stats.evasion = 0;
    g.invulnT = g.hurtCd = 0;
    g.state = 'play';
    this.touch();
    g.hurtPlayer(1e12, null);
    g.cheats.god = keep.god;
    g.stats.evasion = keep.evasion;
    if (g.state === 'play') g.state = was;
    if (g.state === 'dead') this.hide(); // the end screen is what there is to look at now
    return this.say(g.state === 'dead' ? 'Hero killed' : 'The killing blow landed, and something caught it');
  }

  /** Start a fresh run as any hero, locked or not, optionally straight into a later stage (0 to 2). */
  startAs(hero, stage = 0) {
    const g = this.g;
    const ch = CHARACTER_BY_ID[hero];
    if (!ch) return this.say(`No hero called "${hero}".`, false);
    const meta = g.save.meta;
    const lent = !heroUnlocked(meta, ch);
    if (lent) meta.heroes.push(ch.id); // only for as long as it takes to start
    this.hide();
    g.startRun(ch.id);
    if (lent) {
      meta.heroes.splice(meta.heroes.indexOf(ch.id), 1);
      g.persist();
    }
    stage = clamp(Math.round(stage) || 0, 0, THEMES.length - 1);
    if (stage > 0) g.loadStage(stage);
    if (lent || stage > 0) this.touch();
    return this.say(`New run as ${ch.name}${stage ? `, stage ${stage + 1}` : ''}`);
  }

  practice(hero) {
    const g = this.g;
    this.hide();
    g.startPractice(hero || g.run.character.id);
    return this.say('Practice course');
  }

  // ---------------------------------------------------------------- build

  heldWeapon(id) {
    return this.g.run.weapons.find((w) => w.def.id === id) || null;
  }

  /** Add a weapon by id (see WEAPONS). The four weapon slots still apply. */
  weapon(id) {
    const run = this.g.run;
    if (!this.need()) return false;
    const def = WEAPON_BY_ID[id];
    if (!def) return this.say(`No weapon called "${id}".`, false);
    if (this.heldWeapon(id)) return this.say(`${def.name} is already held.`, false);
    if (run.weapons.length >= GAME.WEAPON_SLOTS) return this.say(`All ${GAME.WEAPON_SLOTS} weapon slots are full. Remove one first.`, false);
    run.weapons.push(makeWeapon(def));
    this.rebuilt();
    return this.say(`${def.name} added`);
  }

  /** Level a held weapon up `n` times, with common-rarity upgrades rolled the way a level-up rolls them. */
  weaponUp(id, n = 1) {
    const g = this.g;
    if (!this.need()) return false;
    const w = this.heldWeapon(id);
    if (!w) return this.say(`"${id}" is not held.`, false);
    for (let i = 0; i < n; i++) {
      for (const c of rollWeaponUpgrade(g.rnd, w, RARITIES[0])) c.apply(w.s);
      w.level++;
    }
    this.rebuilt();
    return this.say(`${weaponName(w)} is level ${w.level}`);
  }

  /** Bring a weapon to the brink: level EVO_LEVEL and its tome in hand, so the next level-up offers the evolution. */
  ready(id) {
    const run = this.g.run;
    if (!this.need()) return false;
    const w = this.heldWeapon(id);
    if (!w) return this.say(`"${id}" is not held.`, false);
    if (w.evo) return this.say(`${weaponName(w)} has already evolved.`, false);
    if (w.level < EVO_LEVEL) this.weaponUp(id, EVO_LEVEL - w.level);
    const evo = EVOLUTIONS[id];
    const tome = TOME_BY_ID[evo.tome];
    if (!run.tomes.some((t) => t.def === tome) && !this.tome(tome.id)) return this.say(`${w.def.name} is level ${w.level}, but there is no free slot for the ${tome.name}.`, false);
    return this.say(`${w.def.name} is ready: ${evo.name} is offered at the next level-up`);
  }

  /** Evolve a held weapon now, whatever its level and whether or not its tome is held. */
  evolve(id) {
    const run = this.g.run;
    if (!this.need()) return false;
    const w = this.heldWeapon(id);
    if (!w) return this.say(`"${id}" is not held.`, false);
    if (!evolveWeapon(w, run)) return this.say(`${weaponName(w)} has already evolved.`, false);
    this.rebuilt();
    return this.say(`${w.def.name} evolved into ${w.evo.name}`);
  }

  dropWeapon(id) {
    const run = this.g.run;
    if (!this.need()) return false;
    const w = this.heldWeapon(id);
    if (!w) return this.say(`"${id}" is not held.`, false);
    run.weapons.splice(run.weapons.indexOf(w), 1);
    if (w.evo && w.evo.flag) delete run.flags[w.evo.flag];
    this.rebuilt();
    return this.say(`${weaponName(w)} removed`);
  }

  /** Add a tome, or give one that is held `n` more levels, each worth its common value. */
  tome(id, n = 1) {
    const run = this.g.run;
    if (!this.need()) return false;
    const def = TOME_BY_ID[id];
    if (!def) return this.say(`No tome called "${id}".`, false);
    let t = run.tomes.find((x) => x.def === def);
    if (!t) {
      if (run.tomes.length >= GAME.TOME_SLOTS) return this.say(`All ${GAME.TOME_SLOTS} tome slots are full. Remove one first.`, false);
      t = { def, level: 1, value: def.per };
      run.tomes.push(t);
      n--;
    }
    t.level += n;
    t.value += def.per * n;
    this.rebuilt();
    return this.say(`${def.name} is level ${t.level}`);
  }

  dropTome(id) {
    const run = this.g.run;
    if (!this.need()) return false;
    const i = run.tomes.findIndex((t) => t.def.id === id);
    if (i < 0) return this.say(`"${id}" is not held.`, false);
    const [t] = run.tomes.splice(i, 1);
    this.rebuilt();
    return this.say(`${t.def.name} removed`);
  }

  /** Give `n` of an item by id (see ITEMS). */
  item(id, n = 1) {
    const run = this.g.run;
    if (!this.need()) return false;
    const def = ITEM_BY_ID[id];
    if (!def) return this.say(`No item called "${id}".`, false);
    n = clamp(Math.round(n), 1, 99);
    const have = run.items.find((i) => i.def === def);
    if (have) have.count += n;
    else run.items.push({ def, count: n });
    this.rebuilt();
    return this.say(`${def.name} ×${have ? have.count : n}`);
  }

  clearItems() {
    if (!this.need()) return false;
    this.g.run.items.length = 0;
    this.rebuilt();
    return this.say('Every item removed');
  }

  // ---------------------------------------------------------------- enemies and things

  /**
   * Put `n` enemies of a type in front of the camera. opts: `elite`; `affix` (an id from AFFIXES
   * to force one, false for none; left out, the game rolls as it would); `passive` for dummies
   * that stand still and do no harm. Stops at what the game can draw: each type's own cap and
   * GAME.MAX_ENEMIES.
   */
  spawn(type = 'grub', n = 1, opts = {}) {
    const g = this.g;
    if (!this.need()) return false;
    const t = ENEMY_TYPES[type];
    if (!t) return this.say(`No enemy called "${type}".`, false);
    const en = g.enemies;
    let same = 0;
    let all = 0;
    for (const e of en.list) {
      if (!e.alive) continue;
      all++;
      if (e.type === t && !e.boss) same++;
    }
    const want = clamp(Math.round(n) || 1, 1, 1000);
    const count = Math.max(0, Math.min(want, t.cap - same, GAME.MAX_ENEMIES - all));
    if (!count) return this.say(`No room for more: ${same} of ${t.cap} ${type}s and ${all} of ${GAME.MAX_ENEMIES} enemies are up.`, false);
    const far = 9 + Math.sqrt(count) * 0.8;
    for (let i = 0; i < count; i++) {
      const at = this.ahead(far + Math.random() * 7, 1.5);
      const e = en.spawn(type, at.x, at.z, { elite: !!opts.elite, affix: opts.affix, tag: opts.passive ? { left: Infinity } : null });
      if (opts.passive) {
        e.speed = 0;
        e.dmg = 0;
        e.atkCd = Infinity;
        e.shootCd = Infinity;
      }
    }
    this.touch();
    return this.say(`${count} ${opts.elite ? 'elite ' : ''}${type}${count > 1 ? 's' : ''} spawned${count < want ? ` (asked for ${want}; that is all there is room for)` : ''}`);
  }

  /** Summon a boss in front of the camera. `tier` 0 to 2 picks which; left out, the stage's own. */
  boss(tier) {
    const g = this.g;
    if (!this.need()) return false;
    if (g.enemies.boss) return this.say('A boss is already up.', false);
    const at = this.ahead(16);
    const e = g.enemies.spawnBoss(at.x, at.z, tier === undefined ? g.stage : clamp(Math.round(tier) || 0, 0, BOSSES.length - 1));
    this.touch();
    return this.say(`${e.def.name} summoned`);
  }

  killBoss() {
    const g = this.g;
    const b = g.enemies.boss;
    if (!b || !b.alive) return this.say('No boss is up.', false);
    this.touch();
    g.killEnemy(b, null);
    return this.say(`${b.def.name} killed`);
  }

  /** Kill every ordinary enemy, with the drops a kill gives. The boss is left standing. */
  killAll() {
    const g = this.g;
    if (!this.need()) return false;
    const en = g.enemies;
    let n = 0;
    en.clearing = true; // no parting shots from elites caught in the sweep
    for (const e of en.list.slice()) {
      if (!e.alive || e.boss) continue;
      g.killEnemy(e, null);
      n++;
    }
    en.clearing = false;
    this.touch();
    return this.say(`${n} enemies killed`);
  }

  /** Take everything hostile off the field without a trace: enemies, the boss, shots and ground effects. */
  clearEnemies() {
    const g = this.g;
    if (!this.need()) return false;
    g.enemies.clear();
    g.proj.clear();
    g.zones.clear();
    this.touch();
    return this.say('Field cleared');
  }

  /** Use a power-up as if it had been picked up: magnet, blast, tonic, frenzy or heart. */
  power(kind) {
    const g = this.g;
    if (!this.need()) return false;
    if (!POWERS.includes(kind)) return this.say(`No power-up called "${kind}".`, false);
    g.usePower(kind);
    this.touch();
    return this.say(`${kind} used`);
  }

  /** Scatter `n` XP gems ('xp') or coins ('gold') in front of the hero. */
  drops(kind = 'xp', n = 40) {
    const g = this.g;
    if (!this.need()) return false;
    for (let i = 0; i < n; i++) {
      const at = this.ahead(3 + Math.random() * 6, 2.4);
      const y = g.world.surfaceAt(at.x, at.z, g.pc.pos.y + 2);
      if (kind === 'gold') g.pickups.dropGold(at.x, y, at.z, 5);
      else g.pickups.dropXp(at.x, y, at.z, 1 + Math.floor(g.level / 4));
    }
    this.touch();
    return this.say(`${n} ${kind === 'gold' ? 'coins' : 'gems'} dropped`);
  }

  /** Put a chest, shrine, idol or peddler down in front of the hero. Kinds are in PLACEABLE. */
  place(kind) {
    const g = this.g;
    if (!this.need()) return false;
    if (!PLACEABLE[kind]) return this.say(`Nothing called "${kind}" can be placed.`, false);
    const at = this.ahead(5);
    const y = g.world.surfaceAt(at.x, at.z, g.pc.pos.y + 2);
    g.objects.add(kind === 'prize' ? 'chest' : kind, at.x, y, at.z, { free: kind === 'prize' });
    this.touch();
    return this.say(`${PLACEABLE[kind]} placed`);
  }

  // ---------------------------------------------------------------- world

  /**
   * Load a stage (0 to 2) for the run in progress, as the portal would but without the heal.
   * With `seed`, that exact map: the readout shows the seed of the one you are standing in.
   */
  stage(i, seed) {
    const g = this.g;
    if (!this.need()) return false;
    i = clamp(Math.round(i) || 0, 0, THEMES.length - 1);
    seed = Math.floor(Number(seed)) || 0;
    g.practice = false;
    g.loadStage(i, seed > 0 ? new World(seed, i).generate() : null);
    this.touch();
    this.refresh();
    return this.say(`Stage ${i + 1}, ${g.world.theme.name}, seed ${g.world.seed}`);
  }

  /**
   * Teleport: 'spawn', 'gate', the nearest unused object of a type ('chest', 'charge', 'peddler',
   * ...) that the hero is not already standing at, or two numbers, x and z.
   */
  tp(where, z) {
    const g = this.g;
    if (!this.need()) return false;
    const w = g.world;
    const p = g.pc.pos;
    if (typeof where === 'number') {
      if (!Number.isFinite(where + z)) return this.say('tp(x, z) needs two numbers.', false);
      const at = { x: where, z };
      w.confine(at, null, 1);
      g.pc.teleport(at.x, w.surfaceAt(at.x, at.z) + 0.1, at.z);
    } else if (where === 'spawn') {
      g.pc.teleport(w.spawn.x, w.spawn.y + 0.1, w.spawn.z);
    } else {
      let best = null;
      let bestD = Infinity;
      for (const o of g.objects.list) {
        if (o.type !== where || o.used) continue;
        const d = Math.hypot(o.x - p.x, o.z - p.z);
        if (d > 6 && d < bestD) {
          bestD = d;
          best = o;
        }
      }
      if (!best) return this.say(`No other unused ${(PLACE_NAMES[where] || where).toLowerCase()} on this map.`, false);
      // stand a step toward the middle of the map from it, looking at it (and outside a rally shrine's ring, which fires on touch)
      const off = best.type === 'gate' ? 3.5 : best.type === 'charge' ? (best.r || 4.2) + 1.8 : 1.7;
      const a = Math.atan2(-best.z, -best.x);
      const x = best.x + Math.cos(a) * off;
      const zz = best.z + Math.sin(a) * off;
      g.pc.teleport(x, w.surfaceAt(x, zz, best.y + 2.5) + 0.1, zz);
      g.cam.yaw = Math.atan2(x - best.x, zz - best.z);
    }
    this.touch();
    return this.say(`Teleported to ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
  }

  /** Summon the stage boss at its gate, as pressing interact there does. */
  summon() {
    const g = this.g;
    if (!this.need()) return false;
    if (!g.objects.gate) return this.say('This map has no boss gate.', false);
    if (g.enemies.boss) return this.say('A boss is already up.', false);
    g.summonBoss(g.objects.gate);
    this.touch();
    return this.say('Boss summoned at the gate');
  }

  /** Turn the boss gate into the portal to the next stage without a fight. */
  portal() {
    const g = this.g;
    if (!this.need()) return false;
    const gate = g.objects.gate;
    if (!gate) return this.say('This map has no boss gate.', false);
    if (gate.portal) return this.say('The portal is already open.', false);
    g.objects.openPortal();
    this.touch();
    return this.say('Portal open');
  }

  /** End the run as won: the end screen and what follows it. */
  win() {
    const g = this.g;
    if (g.state === 'title' || g.state === 'dead') return this.say('There is no run in progress.', false);
    this.touch();
    this.hide();
    g.win();
    return this.say('Run won');
  }

  // ---------------------------------------------------------------- the save

  /** The title and Workshop screens show what is in the save: redraw whichever is up. */
  redrawMenus() {
    const ui = this.g.ui;
    if (ui.current === 'title') ui.buildTitle();
    else if (ui.current === 'meta') ui.buildMeta();
  }

  shards(n = 100) {
    const g = this.g;
    const meta = g.save.meta;
    meta.shards = Math.max(0, meta.shards + n);
    if (n > 0) meta.earned += n;
    g.persist();
    this.redrawMenus();
    return this.say(`${n >= 0 ? '+' : ''}${n} shards: ${meta.shards} to spend`);
  }

  unlockAll() {
    const g = this.g;
    const meta = g.save.meta;
    for (const ch of CHARACTERS) if (!meta.heroes.includes(ch.id)) meta.heroes.push(ch.id);
    g.persist();
    this.redrawMenus();
    return this.say('Every hero unlocked in the save');
  }

  /** The whole save as JSON text. */
  exportSave() {
    return JSON.stringify(this.g.save, null, 1);
  }

  /** Replace the save with JSON text from exportSave(), then reload the page to pick it up. */
  importSave(json) {
    let d;
    try {
      d = JSON.parse(json);
    } catch (e) {
      return this.say(`That is not JSON: ${e.message}`, false);
    }
    if (!d || typeof d !== 'object' || Array.isArray(d)) return this.say('A save is a JSON object.', false);
    localStorage.setItem(this.saveKey, JSON.stringify(d));
    location.reload();
    return true;
  }

  /** Delete the whole save and reload: a first-time player's game. The panel asks before calling this. */
  wipeSave() {
    localStorage.removeItem(this.saveKey);
    location.reload();
    return true;
  }

  // ---------------------------------------------------------------- view

  /** Flip a preference, or set it with `on`: overlay, boxes, nohud, countRuns, keep. */
  pref(id, on) {
    if (!(id in this.prefs) || id === 'cheats') return this.say(`No setting called "${id}".`, false);
    this.prefs[id] = on === undefined ? !this.prefs[id] : !!on;
    this.savePrefs();
    this.applyView();
    this.refresh();
    return true;
  }

  applyView() {
    if (!this.on) return;
    document.body.classList.toggle('dev-nohud', this.prefs.nohud);
    if (!this.prefs.boxes) this.dropBoxes();
    this.acc = 1; // redraw the readout on the next frame
  }

  dropBoxes() {
    if (!this.boxMesh) return;
    this.g.scene.remove(this.boxMesh);
    this.boxMesh.geometry.dispose();
    this.boxMesh.material.dispose();
    this.boxMesh = this.boxWorld = null;
  }

  /** One set of line segments: every collision box, a square round each bounce pad, the rim the hero cannot pass. */
  buildBoxes() {
    this.dropBoxes();
    const g = this.g;
    const w = g.world;
    const RING = 180;
    const pos = new Float32Array((w.boxes.length * 12 + w.pads.length * 4 + RING) * 6);
    let k = 0;
    const seg = (ax, ay, az, bx, by, bz) => {
      pos[k++] = ax;
      pos[k++] = ay;
      pos[k++] = az;
      pos[k++] = bx;
      pos[k++] = by;
      pos[k++] = bz;
    };
    const loop = (x0, x1, y, z0, z1) => {
      seg(x0, y, z0, x1, y, z0);
      seg(x1, y, z0, x1, y, z1);
      seg(x1, y, z1, x0, y, z1);
      seg(x0, y, z1, x0, y, z0);
    };
    for (const b of w.boxes) {
      loop(b.minX, b.maxX, b.minY, b.minZ, b.maxZ);
      loop(b.minX, b.maxX, b.maxY, b.minZ, b.maxZ);
      seg(b.minX, b.minY, b.minZ, b.minX, b.maxY, b.minZ);
      seg(b.maxX, b.minY, b.minZ, b.maxX, b.maxY, b.minZ);
      seg(b.maxX, b.minY, b.maxZ, b.maxX, b.maxY, b.maxZ);
      seg(b.minX, b.minY, b.maxZ, b.minX, b.maxY, b.maxZ);
    }
    for (const p of w.pads) loop(p.x - p.r, p.x + p.r, p.y + 0.15, p.z - p.r, p.z + p.r);
    const R = GAME.PLAY_RADIUS;
    // the edge: a crater's rim, or a ring's two sides (Halo World) round its whole length
    const rim = w.ring
      ? (i) => {
          const x = ((i % (RING / 2)) / (RING / 2)) * w.L;
          const z = (i < RING / 2 ? 1 : -1) * w.playEdge(0, 0);
          return [x, w.heightAt(x, z) + 0.6, z];
        }
      : (i) => {
          const a = (i / RING) * Math.PI * 2;
          const x = Math.cos(a) * R;
          const z = Math.sin(a) * R;
          return [x, w.heightAt(x, z) + 0.6, z];
        };
    for (let i = 0; i < RING; i++) if (!w.ring || (i + 1) % (RING / 2)) seg(...rim(i), ...rim(i + 1));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.boxMesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x4dffb0, fog: false, toneMapped: false }));
    this.boxMesh.frustumCulled = false;
    g.scene.add(this.boxMesh);
    this.boxWorld = w;
  }

  // ---------------------------------------------------------------- per frame

  /** Called by the game after every frame it draws. `real` is seconds since the last one; the rest are milliseconds. */
  frame(real, simMs, drawMs) {
    if (!this.on) return;
    const g = this.g;
    // the panel is for a stopped game: if play began behind it (a menu button), get out of the way
    if (this.open && (g.state === 'play' || g.state === 'wait')) this.hide();
    if (g.state === 'play' && !g.run.dev && this.armed()) this.touch();
    if (this.prefs.boxes && this.boxWorld !== g.world) this.buildBoxes();

    this.hist[this.hi] = real * 1000;
    this.hi = (this.hi + 1) % this.hist.length;
    this.sim += (simMs - this.sim) * 0.1;
    this.draw += (drawMs - this.draw) * 0.1;
    const info = g.renderer.info;
    this.calls = info.render.calls;
    this.tris = info.render.triangles;
    info.reset();

    this.acc += real;
    if (this.acc < 0.2) return;
    this.acc = 0;
    this.drawReadout();
  }

  drawReadout() {
    const g = this.g;
    const on = this.active();
    const menu = !!g.ui.current; // a screen is up: title, pause, cards, end
    const lines = [`DEV  ${on.length ? on.join(' · ') : 'press ` for the panel'}`];
    const full = this.prefs.overlay && !menu;
    if (full) {
      const pc = g.pc;
      const p = pc.pos;
      let worst = 0;
      let sum = 0;
      let n = 0;
      for (const ms of this.hist) {
        if (ms <= 0) continue;
        sum += ms;
        n++;
        if (ms > worst) worst = ms;
      }
      const sc = g.director.scale();
      const cv = g.renderer.domElement;
      const tris = this.tris >= 1e6 ? (this.tris / 1e6).toFixed(2) + 'M' : Math.round(this.tris / 1000) + 'k';
      lines.push(
        `fps ${g.fps}   frame ${(n ? sum / n : 0).toFixed(1)} ms   worst ${worst.toFixed(1)}`,
        `sim ${this.sim.toFixed(2)} ms   draw ${this.draw.toFixed(2)} ms   ${this.calls} calls   ${tris} tris`,
        `gfx ${g.gfxLevel.name}   ${cv.width}×${cv.height} px`,
        `enemies ${g.enemies.list.length}/${GAME.MAX_ENEMIES}   shots ${g.proj.list.length}   zones ${g.zones.list.length}   gems ${g.pickups.gems.length}   coins ${g.pickups.coins.length}`,
        `pos ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}   yaw ${Math.round((((g.cam.yaw * 180) / Math.PI) % 360 + 360) % 360)}°`,
        `speed ${pc.hspeed.toFixed(1)} m/s   vy ${pc.vel.y.toFixed(1)}   ${pc.state}   stamina ${pc.stamina.toFixed(1)}/${pc.mods.staminaMax}`,
        `${g.practice ? 'practice course' : `stage ${g.stage + 1} ${g.world.theme.name}`}   seed ${g.world.seed}   clock ${fmtTime(g.stageTime)}`,
        `difficulty ${g.director.minutes().toFixed(1)} min   threat ${threatOf(g).name}   enemy hp ×${sc.hp.toFixed(2)}   dmg ×${sc.dmg.toFixed(2)}`,
        `state ${g.state}   hp ${Math.ceil(g.hp)}/${Math.round(g.stats.maxHp)}   level ${g.level}   your dmg ×${g.damageMul().toFixed(2)}${g.run.dev ? '   (dev run)' : ''}`,
      );
    }
    const text = lines.join('\n');
    const pre = this.over.firstChild;
    if (pre.textContent !== text) pre.textContent = text;
    this.over.classList.toggle('corner', menu);
    this.over.classList.toggle('armed', on.length > 0);
    const cv = this.over.lastChild;
    cv.style.display = full ? '' : 'none';
    if (!full) return;
    // frame times, oldest on the left; the line is 16.7 ms and the top of the graph is 50
    const c = cv.getContext('2d');
    const W = cv.width;
    const H = cv.height;
    c.clearRect(0, 0, W, H);
    const N = this.hist.length;
    for (let i = 0; i < N; i++) {
      const ms = this.hist[(this.hi + i) % N];
      const h = Math.min(H, (ms / 50) * H);
      c.fillStyle = ms < 17.5 ? '#7ff0a0' : ms < 34 ? '#ffd166' : '#ff5a3c';
      c.fillRect(i * (W / N), H - h, W / N - 0.5, h);
    }
    c.fillStyle = 'rgba(255,255,255,.4)';
    c.fillRect(0, H - (16.7 / 50) * H, W, 1);
  }

  // ---------------------------------------------------------------- the panel

  toggle() {
    return this.open ? this.close() : this.show();
  }

  /** Open the panel. A run being played stops for as long as it is up (state 'dev'). */
  show() {
    if (!this.on) return false;
    const g = this.g;
    if (g.state === 'play' || g.state === 'wait') {
      g.state = 'dev'; // set first, so releasing the mouse is not taken for a pause
      g.wantPlay = false;
      g.ui.setResumeHint(false);
      g.input.unlock();
    }
    this.open = true;
    this.el.classList.add('on');
    this.refresh();
    return true;
  }

  /** Close the panel and, if it had stopped a run, carry on playing. */
  close() {
    this.hide();
    if (this.g.state === 'dev') this.g.play();
    return true;
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.el.classList.remove('on');
    if (this.el.contains(document.activeElement)) document.activeElement.blur();
  }

  build() {
    const g = this.g;
    this.css = document.createElement('style');
    this.css.textContent = CSS;
    document.head.appendChild(this.css);

    this.over = document.createElement('div');
    this.over.id = 'dev-over';
    this.over.innerHTML = '<pre></pre><canvas width="240" height="34"></canvas>';
    document.body.appendChild(this.over);

    const check = (kind, o) => `<label title="${esc(o.tip || '')}"><input type="checkbox" data-${kind}="${o.id}">${esc(o.label)}${o.key ? `<kbd>${o.key}</kbd>` : ''}</label>`;
    const byRarity = RARITIES.map((r, i) => `<optgroup label="${r.name}">${opts(ITEMS.filter((it) => it.rarity === i), (it) => it.id, (it) => `${it.name}: ${it.desc}`)}</optgroup>`).join('');
    const el = (this.el = document.createElement('div'));
    el.id = 'dev';
    el.innerHTML = `
      <div class="dv-head"><b>DEV TOOLS</b><span id="dv-state"></span><button data-do="close" title="Close the panel and carry on (or click the game)">Close <kbd>\`</kbd></button></div>
      <div id="dv-msg"></div>

      <details open><summary>Cheats</summary>
        <div class="dv-grid" id="dv-cheats">${CHEATS.map((c) => check('cheat', c)).join('')}</div>
      </details>

      <details open><summary>Time</summary>
        <div class="dv-row" id="dv-speeds"><span>Speed</span>${SPEEDS.map((s) => `<button data-do="speed" data-v="${s}">${s}×</button>`).join('')}</div>
        <div class="dv-row dv-run">
          <button data-do="step" title="Advance the stopped game by one sixtieth of a second">Step a frame</button>
          <button data-do="clock" data-v="60" title="Move the stage clock, and the difficulty with it, a minute on">Clock +1 min</button>
          <button data-do="clock" data-v="swarm" title="Put the stage clock ten seconds before the final swarm">To the final swarm</button>
        </div>
      </details>

      <details open class="dv-run"><summary>Hero</summary>
        <div class="dv-row">
          <button data-do="heal">Heal</button>
          <button data-do="level" data-v="1" title="One level-up: its cards wait in the tray">+1 level <kbd>F7</kbd></button>
          <button data-do="level" data-v="10" data-auto="1" title="Ten levels with a random card taken for each, nothing left in the tray">+10 auto</button>
          <button data-do="gold" data-v="500">+500 gold</button>
          <button data-do="die" title="A killing blow, past god mode: tests revives and the end screen">Kill</button>
        </div>
      </details>

      <details open class="dv-run"><summary>Build</summary>
        <div class="dv-row"><select id="dv-weapon">${opts(WEAPONS, (w) => w.id, (w) => `${w.name} → ${EVOLUTIONS[w.id].name}`)}</select><button data-do="weapon">Add weapon</button></div>
        <div id="dv-weapons"></div>
        <div class="dv-row"><select id="dv-tome">${opts(TOMES, (t) => t.id, (t) => `${t.name}: ${t.label}`)}</select><button data-do="tome" title="Adds the tome, or gives it another level if it is held">Add / level tome</button></div>
        <div id="dv-tomes"></div>
        <div class="dv-row"><select id="dv-item">${byRarity}</select><button data-do="item" data-v="1">+1</button><button data-do="item" data-v="5">+5</button><button data-do="items0" title="Remove every item">Clear</button></div>
      </details>

      <details open class="dv-run"><summary>Enemies</summary>
        <div class="dv-row">
          <select id="dv-etype">${opts(Object.values(ENEMY_TYPES), (t) => t.id, (t) => t.id)}</select>
          <select id="dv-ecount">${opts([1, 5, 20, 50, 100, 380], (n) => n, (n) => `× ${n}`)}</select>
          <button data-do="spawn" title="In front of the camera">Spawn</button>
        </div>
        <div class="dv-row">
          <label><input type="checkbox" id="dv-elite">Elite</label>
          <select id="dv-affix" title="An elite's modifier"><option value="">modifier: as the game rolls</option><option value="none">modifier: none</option>${opts(Object.keys(AFFIXES), (a) => a, (a) => `modifier: ${AFFIXES[a].name.toLowerCase()}`)}</select>
          <label title="They stand still and do no harm, like the practice course's"><input type="checkbox" id="dv-passive">Dummies</label>
        </div>
        <div class="dv-row">
          <select id="dv-boss">${opts(BOSSES, (b) => BOSSES.indexOf(b), (b) => b.name)}</select>
          <button data-do="boss" title="In front of the camera">Summon boss</button>
          <button data-do="killboss">Kill boss</button>
        </div>
        <div class="dv-row">
          <button data-do="killall" title="Kills every ordinary enemy; they drop what they would">Kill all <kbd>F6</kbd></button>
          <button data-do="clear" title="Removes enemies, the boss, shots and ground effects, with no drops">Clear the field</button>
        </div>
      </details>

      <details class="dv-run"><summary>Pickups and objects</summary>
        <div class="dv-row"><span>Use</span>${POWERS.map((p) => `<button data-do="power" data-v="${p}">${p}</button>`).join('')}</div>
        <div class="dv-row"><select id="dv-place">${opts(Object.keys(PLACEABLE), (k) => k, (k) => PLACEABLE[k])}</select><button data-do="place" title="Five metres in front of the camera">Place</button><button data-do="drops" data-v="xp">Gems</button><button data-do="drops" data-v="gold">Coins</button></div>
      </details>

      <details><summary>World</summary>
        <div class="dv-row"><select id="dv-hero"></select><select id="dv-stage">${opts(THEMES, (t) => THEMES.indexOf(t), (t) => `Stage ${THEMES.indexOf(t) + 1}: ${t.name}`)}</select><button data-do="start" title="A fresh run as this hero, locked or not, starting on this stage">New run</button><button data-do="practice">Practice</button></div>
        <div class="dv-row dv-run"><span>This run to</span>${THEMES.map((t, i) => `<button data-do="stage" data-v="${i}" title="${esc(t.name)}">Stage ${i + 1}</button>`).join('')}</div>
        <div class="dv-row dv-run"><input type="number" id="dv-seed" min="1" step="1" placeholder="map seed"><button data-do="seed" title="Rebuild this stage from a seed. The readout shows the seed of the map you are in.">Load seed</button><span id="dv-seednow"></span></div>
        <div class="dv-row dv-run" id="dv-tp"></div>
        <div class="dv-row dv-run">
          <button data-do="summon">Summon boss at gate</button>
          <button data-do="portal" title="The gate becomes the portal to the next stage, no fight needed">Open portal</button>
          <button data-do="win" title="Ends the run as won">Win run</button>
        </div>
      </details>

      <details><summary>View</summary>
        <div class="dv-grid">${VIEW.map((v) => check('pref', v)).join('')}</div>
      </details>

      <details><summary>Save</summary>
        <div class="dv-row"><button data-do="shards" data-v="100">+100 shards</button><button data-do="shards" data-v="1000">+1000</button><button data-do="unlock" title="Writes every hero into the save as unlocked">Unlock all heroes</button></div>
        <div class="dv-grid one">
          ${check('pref', { id: 'countRuns', label: 'Runs that used dev tools still count', tip: 'Off: a run a cheat or command touched writes no records, pays no shards and unlocks nothing.' })}
          ${check('pref', { id: 'keep', label: 'Keep dev tools on in this browser', tip: 'On: they load without ?dev in the address. Turn off here, or with MEGALOCK.dev.disable().' })}
        </div>
        <div class="dv-row"><button data-do="export" title="Writes the save into the box below as JSON">Export</button><button data-do="import" title="Replaces the save with the JSON in the box and reloads">Import</button><button data-do="wipe" class="hot" title="Deletes the whole save and reloads">Wipe save</button></div>
        <textarea id="dv-save" spellcheck="false" placeholder="Export fills this with the save. Paste a save here and press Import to load it."></textarea>
      </details>

      <p class="dv-foot"><kbd>\`</kbd> panel · <kbd>F2</kbd> readout · <kbd>F3</kbd> god · <kbd>F4</kbd> noclip · <kbd>F6</kbd> kill all · <kbd>F7</kbd> level up · <kbd>F8</kbd> slow motion · <kbd>F9</kbd> fast forward<br>The same commands are on the console as <b>MEGALOCK.dev</b>, for example <b>MEGALOCK.dev.spawn('brute', 20, { elite: true })</b>.</p>`;
    document.body.appendChild(el);

    el.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-do]');
      if (b) this.act(b.dataset);
    });
    el.addEventListener('change', (e) => {
      const d = e.target.dataset;
      if (d.cheat) this.cheat(d.cheat, e.target.checked);
      else if (d.pref) this.pref(d.pref, e.target.checked);
    });
    // capture phase, like the game's own key handler: a hotkey must not also reach a focused control
    this.onKeyDown = (e) => {
      const hot = HOTKEYS[e.code];
      if (!hot || e.repeat || e.ctrlKey || e.altKey || e.metaKey || g.input.listener) return;
      e.preventDefault();
      hot(this);
    };
    window.addEventListener('keydown', this.onKeyDown, true);
    // clicking the game behind the panel is the quick way back in
    this.onCanvas = () => {
      if (this.open && g.state === 'dev') this.close();
    };
    g.renderer.domElement.addEventListener('click', this.onCanvas);
  }

  /** A panel button was pressed: `d` is its data attributes. */
  act(d) {
    const g = this.g;
    const val = (id) => this.el.querySelector('#' + id).value;
    const checked = (id) => this.el.querySelector('#' + id).checked;
    const run = {
      close: () => this.close(),
      speed: () => this.speed(+d.v),
      step: () => this.step(),
      clock: () => this.clock(d.v === 'swarm' ? GAME.STAGE_TIME - 10 : g.stageTime + +d.v),
      heal: () => this.heal(),
      level: () => this.levels(+d.v, d.auto === '1'),
      gold: () => this.gold(+d.v),
      die: () => this.die(),
      weapon: () => this.weapon(val('dv-weapon')),
      wup: () => this.weaponUp(d.id),
      ready: () => this.ready(d.id),
      evolve: () => this.evolve(d.id),
      wdrop: () => this.dropWeapon(d.id),
      tome: () => this.tome(val('dv-tome')),
      tup: () => this.tome(d.id),
      tdrop: () => this.dropTome(d.id),
      item: () => this.item(val('dv-item'), +d.v),
      items0: () => this.clearItems(),
      spawn: () => this.spawn(val('dv-etype'), +val('dv-ecount'), { elite: checked('dv-elite'), affix: { '': undefined, none: false }[val('dv-affix')] ?? val('dv-affix'), passive: checked('dv-passive') }),
      boss: () => this.boss(+val('dv-boss')),
      killboss: () => this.killBoss(),
      killall: () => this.killAll(),
      clear: () => this.clearEnemies(),
      power: () => this.power(d.v),
      place: () => this.place(val('dv-place')),
      drops: () => this.drops(d.v),
      start: () => this.startAs(val('dv-hero'), +val('dv-stage')),
      practice: () => this.practice(val('dv-hero')),
      stage: () => this.stage(+d.v),
      seed: () => (+val('dv-seed') > 0 ? this.stage(g.stage, +val('dv-seed')) : this.say('Type a seed first: a whole number above zero.', false)),
      tp: () => this.tp(d.v),
      summon: () => this.summon(),
      portal: () => this.portal(),
      win: () => this.win(),
      shards: () => this.shards(+d.v),
      unlock: () => this.unlockAll(),
      export: () => {
        const box = this.el.querySelector('#dv-save');
        box.value = this.exportSave();
        box.select();
        return this.say('The save is in the box, selected: copy it out');
      },
      import: () => this.importSave(val('dv-save')),
      wipe: () => confirm('Delete the whole MegaLock save in this browser (settings, key bindings, shards, unlocks, records) and reload?') && this.wipeSave(),
    }[d.do];
    if (!run) return;
    run();
    this.refresh();
  }

  /** Bring the panel in line with the game: ticks, the held build, where there is to teleport to. */
  refresh() {
    if (!this.el || !this.open) return;
    const g = this.g;
    const el = this.el;
    const q = (s) => el.querySelector(s);
    const inRun = g.state !== 'title';
    el.classList.toggle('norun', !inRun);
    q('#dv-state').textContent = g.state === 'dev' ? 'game stopped' : g.state === 'title' ? 'title screen' : g.state;
    q('#dv-msg').textContent = this.msg;
    q('#dv-msg').classList.toggle('bad', !this.ok);
    for (const box of el.querySelectorAll('input[data-cheat]')) box.checked = g.cheats[box.dataset.cheat];
    for (const box of el.querySelectorAll('input[data-pref]')) box.checked = this.prefs[box.dataset.pref];
    for (const b of q('#dv-speeds').querySelectorAll('button')) b.classList.toggle('sel', +b.dataset.v === g.timeScale);

    const run = g.run;
    const btn = (act, id, text, title = '') => `<button data-do="${act}" data-id="${id}"${title ? ` title="${esc(title)}"` : ''}>${text}</button>`;
    q('#dv-weapons').innerHTML = !inRun
      ? ''
      : run.weapons
          .map((w) => {
            const id = w.def.id;
            const evo = w.evo ? '' : btn('ready', id, 'Ready', `Level ${EVO_LEVEL} and the ${TOME_BY_ID[EVOLUTIONS[id].tome].name}: the next level-up offers ${EVOLUTIONS[id].name}`) + btn('evolve', id, 'Evolve', `Become ${EVOLUTIONS[id].name} now`);
            return `<div class="dv-held"><span>${esc(weaponName(w))} <i>lv ${w.level}</i></span>${btn('wup', id, '+1')}${evo}${btn('wdrop', id, '×', 'Remove')}</div>`;
          })
          .join('');
    q('#dv-tomes').innerHTML = !inRun ? '' : run.tomes.map((t) => `<div class="dv-held"><span>${esc(t.def.name)} <i>lv ${t.level}</i></span>${btn('tup', t.def.id, '+1')}${btn('tdrop', t.def.id, '×', 'Remove')}</div>`).join('');

    const hero = q('#dv-hero');
    const pick = hero.value || run.character.id;
    hero.innerHTML = opts(CHARACTERS, (c) => c.id, (c) => `${c.name}${heroUnlocked(g.save.meta, c) ? '' : ' (locked)'}`);
    hero.value = pick;
    const here = new Set(g.objects.list.filter((o) => !o.used).map((o) => o.type));
    q('#dv-tp').innerHTML = '<span>Go to</span><button data-do="tp" data-v="spawn">Start</button>' + Object.keys(PLACE_NAMES).filter((t) => here.has(t)).map((t) => `<button data-do="tp" data-v="${t}" title="The nearest one you are not standing at">${PLACE_NAMES[t]}</button>`).join('');
    q('#dv-seednow').textContent = inRun ? `now ${g.world.seed}` : '';
  }
}

const CSS = `
#dev { position: fixed; top: 0; right: 0; bottom: 0; width: 384px; max-width: 100vw; z-index: 60; display: none; overflow-y: auto; padding: 10px 12px 18px; background: rgba(10, 13, 20, .95); border-left: 1px solid var(--line2); box-shadow: -14px 0 40px rgba(0, 0, 0, .45); font-size: 12px; line-height: 1.3; color: var(--text); }
#dev.on { display: block; }
#dev button { background: rgba(255, 255, 255, .09); border: 1px solid var(--line); border-radius: 6px; padding: 4px 8px; font-size: 12px; font-weight: 700; white-space: nowrap; }
#dev button:hover { background: rgba(255, 255, 255, .18); border-color: var(--line2); }
#dev button:active { transform: translateY(1px); }
#dev button.sel { background: #ff7ad9; border-color: #ff7ad9; color: #1a0a16; }
#dev button.hot { color: #ffb0a0; border-color: rgba(255, 90, 60, .5); }
#dev kbd { font: inherit; font-size: 10px; font-weight: 800; background: rgba(255, 255, 255, .16); border-radius: 4px; padding: 0 4px; margin-left: 5px; }
#dev select, #dev input[type=number], #dev textarea { font: inherit; font-size: 12px; color: var(--text); background: #141a26; border: 1px solid var(--line2); border-radius: 6px; padding: 3px 5px; min-width: 0; }
#dev select { flex: 1 1 90px; }
#dev input[type=number] { width: 104px; }
#dev input[type=checkbox] { accent-color: #ff7ad9; margin: 0 6px 0 0; vertical-align: -2px; }
#dev textarea { display: block; width: 100%; height: 82px; margin-top: 6px; resize: vertical; font-family: ui-monospace, Consolas, monospace; font-size: 11px; user-select: text; -webkit-user-select: text; }
#dev details { border-top: 1px solid var(--line); padding: 7px 0 3px; }
#dev summary { cursor: pointer; font-size: 11px; font-weight: 800; letter-spacing: .2em; text-transform: uppercase; color: #ff7ad9; margin-bottom: 6px; }
#dev.norun .dv-run { opacity: .4; }
.dv-head { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
.dv-head b { font-size: 15px; letter-spacing: .16em; color: #ff7ad9; }
.dv-head span { flex: 1; color: var(--dim); }
#dv-msg { min-height: 16px; margin-bottom: 7px; color: var(--acc); font-weight: 700; }
#dv-msg.bad { color: #ff8a8a; }
.dv-row { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; margin-bottom: 6px; }
.dv-row > span { color: var(--dim); }
.dv-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px 10px; margin-bottom: 6px; }
.dv-grid.one { grid-template-columns: 1fr; }
.dv-grid label, .dv-row label { cursor: pointer; white-space: nowrap; }
.dv-held { display: flex; gap: 4px; align-items: center; margin: 0 0 4px 8px; }
.dv-held span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dv-held i { font-style: normal; color: var(--dim); }
.dv-foot { margin: 8px 0 0; padding-top: 8px; border-top: 1px solid var(--line); color: var(--dim); line-height: 1.7; }
.dv-foot kbd { margin: 0 2px 0 0; }
.dv-foot b { color: var(--soft); font-weight: 600; font-family: ui-monospace, Consolas, monospace; font-size: 11px; }
#dev-over { position: fixed; left: 18px; top: 44px; z-index: 55; pointer-events: none; padding: 5px 8px 6px; border-radius: 7px; background: rgba(6, 9, 14, .62); color: #e6ecf5; }
#dev-over.corner { left: auto; right: 12px; top: 10px; }
#dev-over pre { margin: 0; font: 11px/1.5 ui-monospace, Consolas, monospace; white-space: pre; }
#dev-over pre::first-line { color: #ff7ad9; font-weight: 700; }
#dev-over.armed { box-shadow: inset 2px 0 0 #ff7ad9; }
#dev-over canvas { display: block; margin-top: 4px; width: 240px; height: 34px; }
body.dev-nohud #hud, body.dev-nohud #overlay { visibility: hidden; }
`;
