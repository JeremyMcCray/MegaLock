// MegaLock: game orchestration. Owns the renderer, the run state and the frame loop, and wires
// the movement controller, enemies, weapons, pickups and UI together.

import * as THREE from 'three';
import { BEAT, GAME, COOP, HURT, THREAT, THREAT_DEFAULT, STILTS, threatIndex, threatOf } from './config.js';
import { World, THEMES, makePracticeWorld } from './world.js';
import { PlayerController } from './player.js';
import { SceneBuilder, Lighting, ChaseCamera } from './scene.js';
import { Post } from './post.js';
import { SHARED, setLite, INK_LAYER, setRing, ringCentre } from './gfx.js';
import { RingWorld, HALO, lapsOf, gateSiteFor } from './ring.js';
import { buildRing, ringFrame, ringMinimap } from './haloscene.js';
import { FX } from './fx.js';
import { Projectiles, Zones } from './combat.js';
import { Enemies, Director, BOSSES } from './enemies.js';
import { Pickups, Interactables, rollBoons, POWER_NAMES, POWER_COLORS } from './objects.js';
import { WEAPONS, WEAPON_BY_ID, makeWeapon, rollWeaponUpgrade, EVOLUTIONS, EVO_LEVEL, canEvolve, evolveWeapon, weaponName } from './weapons.js';
import { CROWD, CHARACTERS, TOMES, TOME_BY_ID, PROJECTILE_CARD, RARITIES, rollRarity, rollItem, computeStats, xpForLevel, baseStats, heroAs, loadoutOf, normalizeLoadouts, LOADOUT_WEAPONS } from './data.js';
import { defaultMeta, normalizeMeta, metaStats, metaPerks, shardsFor, heroUnlocked, unlockByFeats, buyUpgrade, refundAll, buyHero } from './meta.js';
import { makeAbility } from './abilities.js';
import { gore, goreRecord } from './gore.js';
import { stomp, stompRecord } from './stomp.js';
import { shift, stepNatter, decoyOf } from './natter.js';
import { stepThread, loopRecord } from './thread.js';
import { share } from './seam.js';
import { stepBeat, heard, noteRecord, grooveOf, periodOf, bandOf } from './beat.js';
import { PlayerModel } from './playermodel.js';
import { skinOf, normalizeSkins } from './skins.js';
import { Audio } from './audio.js';
import { Input, normalizeBinds } from './input.js';
import { UI } from './ui.js';
import { icon } from './icons.js';
import { DevTools, newCheats, noclipStep } from './dev.js';
import { Versus } from './versus.js';
import { normalizeSeeded, makeSeedRun, seedDice, seedWorld, clockBonus, scoreOf, recordResult, boardFor, ladderOf } from './seeded.js';
import { Cine } from './cine/director.js';
import { FILMS } from './cine/films/index.js';
import { mulberry32, clamp, lerp, weightedPick, TAU } from './util.js';

const SAVE_KEY = 'megalock.v1';
// gfx is the graphics level (an index into QUALITY). While gfxAuto is set the game picks it: High
// with a graphics card, Minimal without, and a step down if the title screen cannot be drawn at
// a playable rate. Moving the slider clears the flag for good.
// threat is the difficulty level last picked (an index into THREAT, config.js): the one a new run starts at.
const DEFAULT_SETTINGS = { sens: 1, fov: 80, volume: 0.6, autoHop: true, numbers: true, shadows: true, invertY: false, showFps: false, gfx: 3, gfxAuto: true, threat: THREAT_DEFAULT };
// Per graphics level: ground cover density, MSAA samples, bloom, shadow map size (0 none, 1 small,
// 2 full), highest and lowest pixel ratio, most pixels drawn. Minimal is for browsers drawing
// without a graphics card: no ground cover or shadows, simpler shaders, a small picture scaled up.
const QUALITY = [
  { name: 'Minimal', detail: 0, samples: 0, bloom: false, shadows: 0, ratio: 1, floor: 0.25, pixels: 0.3e6, lite: true },
  { name: 'Low', detail: 0.3, samples: 0, bloom: false, shadows: 1, ratio: 1, floor: 0.5, pixels: 1.6e6, lite: false },
  { name: 'Medium', detail: 0.6, samples: 2, bloom: true, shadows: 1, ratio: 1.25, floor: 0.5, pixels: 2.6e6, lite: false },
  { name: 'High', detail: 1, samples: 4, bloom: true, shadows: 2, ratio: 2, floor: 0.5, pixels: 4.4e6, lite: false },
];
const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|software|basic render/i;
const HALO_BEAM = new THREE.Color(0x8cf0ff).multiplyScalar(1.1);
const ITEM_PRICES = [25, 45, 80, 140, 260];
// shrine boons and power-ups borrow the icon of the tome or item that does the same job
const BOON_ICON = { damage: 'might', attackSpeed: 'haste', count: 'volley', size: 'reach', crit: 'focus', maxHp: 'vitality', regen: 'mending', shield: 'ward', armor: 'plating', moveSpeed: 'swift', luck: 'fortune', xp: 'insight', pickup: 'pull', staminaRegen: 'vigor', jump: 'spring' };
const POWER_ICON = { magnet: 'pull', blast: 'mines', tonic: 'mending', frenzy: 'haste' };
// title screen camera: a low lens looking up at the hero, who stands right of centre
const TITLE = { fov: 40, dist: 4.7, eye: 0.58, aim: 1.2, shift: 0.17, turn: 0.42 };
// Where something a hero's weapon stands beside it on the title screen goes (escortFor): this far
// to one side of the hero across the frame and this far behind it (m), turned this far in toward it (radians)
const ESCORT = { side: 1.25, back: 0.9, turn: 0.25 };
// Shown one at a time early in the first stage, until the player has finished a few runs.
// `k(action)` gives the name of the key currently bound to an action.
const TIPS = [
  // Hush's Dash throws her dummy instead (natter.js), and Coil's stilts never slide (stomp.js)
  [5, (k, g) => (g.stats.puppet > 0 ? [`${k('dash')}: throw Natter`, `Thrown where you look, for one stamina bar. ${k('dash')} again puts you where he is. Everything near him hunts him.`] : [`${k('dash')}: dash`, 'Costs one stamina bar (under the crosshair).'])],
  [10, (k, g) => (g.ability.def ? [`${k('ability')}: ${g.ability.def.name}`, g.ability.def.desc] : null)],
  [14, (k, g) => (g.stats.puppet > 0 ? null : ['Dash jump', `Dash, then press ${k('jump')} when the bars glow blue.`])],
  [24, (k, g) => (g.stats.stomp > 0 ? ['Stilts', `Come down on enemies to stomp them and bounce higher. Hold ${k('crouch')} to plant the stilts and wind them, then ${k('jump')} to launch.`] : g.stats.beat > 0 ? ['The beat', `Your drum is struck on every other beat, and a hop is two beats long. ${k('jump')} or ${k('dash')} on the beat to ring out a note and build Groove. Out of time? An air jump or a down dash changes when you land.`] : g.stats.thread > 0 ? ['Your thread', `You leave a line of stitches behind you. Cross it, and the loop pulls tight on everything inside. ${k('ability')} reels you in to the ring at its far end, closing the shape.`] : ['Slide', `Hold ${k('crouch')} when you are fast or on a slope. Jump out of it to keep the speed.`])],
  [36, (k) => ['Air strafe', `In the air, hold ${k('left')} or ${k('right')} and turn the camera the same way to gain speed.`]],
  [48, (k) => ['Walls and ledges', `${k('jump')} next to a wall kicks off it. Push into a ledge to climb it.`]],
  [62, () => ['Rally shrines', 'Run or fly through a blue hoop for a permanent boon, then race the clock to the next one for better boons. Chests cost gold.']],
  [80, () => ['Evolutions', `A weapon at level ${EVO_LEVEL} evolves if you also hold its tome. The cards say which.`]],
];

/** The graphics driver's name, as far as the browser will tell. */
function rendererName(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
  } catch (e) {
    return '';
  }
}

class Game {
  constructor() {
    this.loadSave();
    const canvas = document.getElementById('c');
    this.overlay = document.getElementById('overlay');
    // anti-aliasing happens in the post pipeline's multisampled target, not on the canvas
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // A browser without graphics acceleration draws every pixel on the processor, which the full
    // look is far too heavy for: start those on the Minimal level.
    this.softGL = SOFTWARE_GL.test(rendererName(this.renderer.getContext()));
    this.gfxNames = QUALITY.map((q) => q.name);
    const drawnBy = this.softGL ? 'soft' : 'gpu';
    if (this.settings.gfxAuto && this.settings.gfxAuto !== drawnBy) {
      // first start, or acceleration was switched on or off since the level was last picked
      this.settings.gfx = this.softGL ? 0 : QUALITY.length - 1;
      this.settings.gfxAuto = drawnBy;
    }
    this.gfxLowered = false;
    this.slowT = -2; // seconds of slow frames; starts below zero to let the first shaders compile
    this.post = new Post(this.renderer);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(80, 1, 0.1, 900);
    this.gfxTime = 0;

    this.rnd = mulberry32((Date.now() & 0xffffff) + 1);
    this.audio = new Audio();
    this.input = new Input(canvas, this.save.binds);
    this.fx = new FX(this.scene, this.overlay);
    this.builder = new SceneBuilder(this.scene);
    this.lighting = new Lighting(this.scene);
    this.cam = new ChaseCamera(this.camera);
    this.world = new World(7, 0).generate();
    this.pc = new PlayerController(this.world);
    this.model = new PlayerModel(this.scene, this.fx);
    this.enemies = new Enemies(this, this.scene);
    this.director = new Director(this);
    this.proj = new Projectiles(this);
    this.zones = new Zones(this);
    this.pickups = new Pickups(this);
    this.objects = new Interactables(this, this.scene);

    this.state = 'title';
    this.noLock = /[?&]nolock/.test(location.search);
    this.acc = 0;
    this.time = 0;
    this.last = performance.now();
    this.fps = 60;
    this.fpsAcc = 0;
    this.fpsN = 0;
    this.wantPlay = false;
    this.pausedAt = 0;
    this.stats = baseStats();
    // Switches the dev toolkit flips (dev.js). All off in normal play; the game only ever reads them.
    this.cheats = newCheats();
    this.timeScale = 1;
    this.versus = new Versus(this); // the two-player lobby and match (versus.js, coop.js); 'off' unless another player is linked
    this.ghostModel = null; // the other player's figure, built when a match first needs it
    this.ghostHero = null;
    this.resetRun(CHARACTERS[0]);

    this.ui = new UI(this);
    this.dev = new DevTools(this, SAVE_KEY);
    this.applySettings();
    this.buildScene();
    this.previewCharacter(this.ui.selected);
    this.ui.show('title');

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.input.onLockChange = (locked) => this.onLock(locked);
    this.input.onKey = (code) => this.onKey(code);
    this.film = null; // the hero film on show (cine/director.js), and nothing else runs meanwhile
    window.addEventListener('pointerdown', () => this.skipFilm());
    canvas.addEventListener('click', () => {
      if (this.state === 'play' && !this.input.locked) this.input.lock();
    });
    window.addEventListener('beforeunload', (e) => {
      // Ctrl+W (crouch + forward) would otherwise close the tab mid-run without a word
      if (this.state !== 'title' && this.state !== 'dead' && !this.dev.on) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
    document.addEventListener('fullscreenchange', () => {
      this.lockKeyboard();
    });
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
    // a browser stops drawing frames for a hidden window, and a match must not stop with them
    setInterval(() => this.backgroundStep(), 250);
  }

  // ---------------------------------------------------------------- save / settings

  loadSave() {
    this.save = { settings: { ...DEFAULT_SETTINGS }, records: { runs: 0, bestLevel: 0, bestKills: 0, bosses: 0, wins: 0 }, character: CHARACTERS[0].id, skins: {}, loadouts: {}, binds: normalizeBinds(null), meta: defaultMeta(), seeded: normalizeSeeded(null) };
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        Object.assign(this.save.settings, d.settings || {});
        delete this.save.settings.quality; // an earlier name for the graphics level
        this.save.settings.threat = threatIndex(this.save.settings.threat);
        Object.assign(this.save.records, d.records || {});
        if (d.character) this.save.character = d.character;
        this.save.skins = normalizeSkins(d.skins);
        this.save.loadouts = normalizeLoadouts(d.loadouts);
        this.save.binds = normalizeBinds(d.binds);
        this.save.meta = normalizeMeta(d.meta);
        this.save.seeded = normalizeSeeded(d.seeded);
      }
    } catch (e) {
      /* storage can be unavailable (private mode, file:// policies); play without saving */
    }
    // deeds done before heroes could be unlocked still count
    unlockByFeats(this.save.meta, this.save.records);
    const saved = CHARACTERS.find((c) => c.id === this.save.character);
    if (!saved || !heroUnlocked(this.save.meta, saved)) this.save.character = CHARACTERS[0].id;
    this.settings = this.save.settings;
  }

  persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.save));
    } catch (e) {
      /* ignore */
    }
  }

  // ---------------------------------------------------------------- workshop (permanent upgrades)

  buyUpgrade(id) {
    const ok = buyUpgrade(this.save.meta, id);
    this.audio.unlock();
    this.audio.play(ok ? 'chest' : 'denied', 0.6);
    if (ok) this.persist();
    return ok;
  }

  refundUpgrades() {
    const back = refundAll(this.save.meta);
    this.persist();
    return back;
  }

  buyHero(id) {
    const ch = CHARACTERS.find((c) => c.id === id);
    const ok = !!ch && buyHero(this.save.meta, ch);
    this.audio.unlock();
    this.audio.play(ok ? 'levelup' : 'denied', 0.6);
    if (ok) this.persist();
    return ok;
  }

  /** The skin hero `id` wears (skins.js): its id, or '' for the hero's own look. */
  skinFor(id) {
    const s = this.save.skins;
    return s && skinOf(id, s[id]) ? s[id] : '';
  }

  /** Dress hero `heroId` in skin `skinId` ('' is its own look) from now on. False for a skin it does not have. */
  setSkin(heroId, skinId) {
    if (skinId && !skinOf(heroId, skinId)) return false;
    const s = this.save.skins || (this.save.skins = {});
    if (skinId) s[heroId] = skinId;
    else delete s[heroId];
    this.persist();
    return true;
  }

  /** The loadout hero `id` is played in (data.js: LOADOUTS): its id, or '' for the hero's own way. */
  loadoutFor(id) {
    const s = this.save.loadouts;
    return s && loadoutOf(id, s[id]) ? s[id] : '';
  }

  /** Play hero `heroId` in loadout `id` ('' is its own way) from now on. False for a loadout it does not have. */
  setLoadout(heroId, id) {
    if (id && !loadoutOf(heroId, id)) return false;
    const s = this.save.loadouts || (this.save.loadouts = {});
    if (id) s[heroId] = id;
    else delete s[heroId];
    this.persist();
    return true;
  }

  /** Hero `ch` as this player plays it: in the loadout picked for it (data.js: heroAs). */
  heroFor(ch) {
    return heroAs(ch, this.loadoutFor(ch.id));
  }

  /** Called by the menus after any key binding change. */
  bindsChanged() {
    this.persist();
    this.lockKeyboard();
  }

  /** In fullscreen, ask the browser to leave the bound keys to the game (so Ctrl+W does not close the tab). */
  lockKeyboard() {
    if (document.fullscreenElement && navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(this.input.keyboardCodes()).catch(() => {});
  }

  applySettings() {
    const s = this.settings;
    this.cam.baseFov = s.fov;
    this.audio.setVolume(s.volume);
    this.fx.showNumbers = s.numbers;
    const q = this.gfxLevel;
    this.lighting.setShadows(s.shadows ? q.shadows : 0);
    this.post.setQuality(q.samples, q.bloom);
    setLite(q.lite);
    // the lowest level drops the ink lines (every outlined model is drawn twice) and uses rougher creatures
    if (q.lite) this.camera.layers.disable(INK_LAYER);
    else this.camera.layers.enable(INK_LAYER);
    if (this.enemies) this.enemies.setLite(q.lite);
    if (this.builder.detail !== q.detail) {
      this.builder.detail = q.detail;
      if (this.builder.group) this.buildScene(); // ground cover is built for a density
    }
    if (this.quality !== q) {
      this.quality = q;
      this.resize();
    }
    this.persist();
  }

  /** The row of QUALITY in use. */
  get gfxLevel() {
    return QUALITY[clamp(Math.round(this.settings.gfx), 0, QUALITY.length - 1)] || QUALITY[QUALITY.length - 1];
  }

  /**
   * While the graphics level is still the game's own pick, lower it when frames come too slowly.
   * Judged only where the simulation costs next to nothing (the title screen and the first
   * seconds of a run), so that a slow frame is the picture's fault and not a horde's.
   * `real` is the time since the previous frame in seconds.
   */
  watchFrameRate(real) {
    const s = this.settings;
    const quiet = this.state === 'title' || (this.state === 'play' && this.runTime < 20);
    if (!s.gfxAuto || s.gfx <= 0 || !quiet || document.hidden || real > 1.5) {
      this.slowT = Math.min(this.slowT, 0);
      return;
    }
    if (real > 1 / 24) this.slowT += real;
    else if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - real * 3);
    else this.slowT = Math.min(0, this.slowT + real);
    if (this.slowT < 4) return;
    s.gfx = clamp(Math.round(s.gfx), 1, QUALITY.length - 1) - 1;
    this.slowT = -3; // the new level gets time to settle before it is judged
    this.gfxLowered = true;
    this.applySettings();
    this.ui.syncSettings();
    this.ui.toast(`Graphics: ${this.gfxLevel.name}`, '#ffd166', 'Lowered because the game was running slowly. Change it under Settings.');
  }

  /** Build the visible stage for the current world and switch the lights, sky and grade to its look. */
  buildScene() {
    const ring = !!this.world.ring;
    if (ring) buildRing(this.builder, this.world);
    else {
      setRing(0);
      this.builder.build(this.world);
    }
    // a ring's far side is two radii away, overhead
    this.camera.far = ring ? 2 * HALO.R + 300 : 900;
    this.camera.updateProjectionMatrix();
    this.lighting.setLook(this.builder.look);
    this.post.setLook(this.builder.look);
    this.fx.setLook(this.builder.look);
    this.ui.setMap(ring ? ringMinimap(this.builder, this.world) : this.builder.minimapImage());
    this.titleSpot = null;
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const q = this.quality || QUALITY[QUALITY.length - 1];
    // cap the pixel count so a 4K display does not quadruple the work
    const ratio = Math.max(q.floor, Math.min(window.devicePixelRatio || 1, q.ratio, Math.sqrt(q.pixels / Math.max(1, w * h))));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.post.setSize(w * ratio, h * ratio);
    this.viewHeight = h * ratio;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // damage numbers are drawn at device resolution so they stay sharp
    const odpr = Math.min(window.devicePixelRatio || 1, 2);
    this.overlay.width = Math.round(w * odpr);
    this.overlay.height = Math.round(h * odpr);
  }

  // ---------------------------------------------------------------- run setup

  /** `bare` leaves the Workshop out of it: a versus match starts both players level. */
  resetRun(character, bare = false) {
    const meta = bare ? defaultMeta() : this.save.meta;
    const perks = metaPerks(meta);
    this.run = {
      character,
      weapons: [],
      tomes: [],
      items: [],
      boons: {},
      statues: {}, // golden statues found, by buff id (data.js: STATUE_BUFFS)
      bosses: 0,
      stages: 0, // portals taken
      topSpeed: 0,
      bestHops: 0,
      rerolls: 3 + perks.rerolls,
      banishes: 1 + perks.banishes,
      banished: new Set(), // 'w:<weapon id>' and 't:<tome id>' that level-ups no longer offer
      flags: {}, // set by weapon evolutions
      meta: metaStats(meta),
      revives: perks.revives,
      reviveUsed: false,
      shards: 0, // already paid out for this run
      pay: 0, // seconds played, each weighted by what its threat level pays (see threatPay)
    };
    // the threat level in force: the one picked on the title screen, unless the match says otherwise
    this.threat = bare ? THREAT_DEFAULT : threatIndex(this.settings ? this.settings.threat : undefined);
    this.practice = false;
    this.halo = false; // Halo World: the stages are rings (ring.js)
    this.haloRun = null; // and how far round this one the hero has come: { x0, lap, best, done, dir }
    this.vsMode = null; // 'race', 'war' or 'score' while the run is a versus match, 'coop' while it is a co-op run
    this.seeded = null; // the seed, dice and score of a seeded run (seeded.js); null in any other
    this.ability = makeAbility(character.ability);
    this.goreStat = goreRecord(); // what Tusk's charge has done (gore.js), for the damage table
    this.stompStat = stompRecord(); // and Coil's stomps (stomp.js)
    this.stompChain = 0; // stomps in the chain she is on, and the stacks of damage it has built
    this.stompStacks = 0;
    this.loopStat = loopRecord(); // Bobbin's loops (thread.js)
    this.thread = null; // and the thread she has out, made when first asked for
    this.sharing = false; // a blow is being passed along a seam (seam.js)
    this.crowdN = 0; // enemies close by, for damage that grows with them (data.js: CROWD), and when to count again
    this.crowdT = 0;
    this.noteStat = noteRecord(); // Ruckus's notes (beat.js)
    this.band = null; // and the beat he plays to, made when first asked for
    this.echoes = []; // blows due to land again (the `echo` stat): { e, id, dmg, w, at }
    this.echoing = false; // one of them is landing now
    this.natter = null; // Hush's dummy (natter.js), made when first asked for
    this.decoy = null; // and where he is heckling from this frame, if he is out
    this.overdriveT = 0;
    for (const b of ['damage', 'attackSpeed', 'count', 'size', 'crit', 'maxHp', 'regen', 'shield', 'armor', 'moveSpeed', 'luck', 'xp', 'pickup', 'staminaRegen', 'jump']) this.run.boons[b] = 0;
    this.level = 1;
    this.run.level = 1;
    this.xp = 0;
    this.xpNeed = xpForLevel(1);
    this.gold = perks.gold;
    this.kills = 0;
    this.stage = 0;
    this.loop = 0;
    this.stageTime = 0;
    this.runTime = 0;
    this.greed = 0;
    this.pendingLevels = 0; // level-ups whose cards have not been taken yet
    this.offers = []; // other sets of cards (shrine boons, prize chests) waiting for the tray
    if (this.ui) this.ui.closeTray();
    this.frenzyT = 0;
    this.invulnT = 0;
    this.hurtFlash = 0;
    this.hurtCd = 0; // seconds until the next blow can land (config.js: HURT)
    this.hurtMin = 0; // and the part of that which a crowd cannot shorten
    this.shieldDelay = 0;
    this.hopStacks = 0;
    this.dashId = 0;
    this.wakeT = 0;
    this.endTimer = 0;
    this.tipIndex = 0;
    this.hooks = {};
    this.stats = computeStats(this.run);
    this.hp = this.stats.maxHp;
    this.shield = this.stats.shield;
  }

  // ---------------------------------------------------------------- hero films

  /** Has hero `id` a film to watch? */
  hasFilm(id) {
    return !!FILMS[id];
  }

  /** Play hero `id`'s film (cine/films), from the title screen; it comes back there when it ends or is skipped. */
  playFilm(id) {
    if (this.film || this.state !== 'title' || this.versus.phase !== 'off' || !this.hasFilm(id)) return false;
    this.audio.unlock();
    const calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    try {
      this.film = new Cine(this, FILMS[id], { skin: this.skinFor(id), calm });
    } catch (e) {
      console.error(e); // the film has put back whatever it had changed
      return false;
    }
    this.state = 'film';
    this.ui.show('film');
    return true;
  }

  /** Any key or click ends a film, once it has had a moment to begin (the click that started it does not count). */
  skipFilm() {
    if (this.film && this.film.T > 0.25) this.film.skip();
  }

  /** One frame of the film on show, and back to the title screen after the last. */
  filmStep(dt) {
    this.input.clearEdges();
    let on = false;
    try {
      on = this.film.update(dt);
    } catch (e) {
      console.error(e);
      this.film.finish();
    }
    if (on) return;
    this.film = null;
    this.state = 'title';
    this.ui.show('title');
    this.previewCharacter(this.ui.selected);
    this.sync(0);
  }

  /** Stand hero `id` on the title screen; with `intro` (it has just been picked) it plays its flourish, if it has one. */
  previewCharacter(id, intro = false) {
    const ch = this.heroFor(CHARACTERS.find((c) => c.id === id) || CHARACTERS[0]);
    this.model.setCharacter(ch, this.skinFor(ch.id));
    this.pc.reset();
    const spot = this.titleSpot || (this.titleSpot = this.findTitleSpot());
    this.pc.teleport(spot.x, spot.y, spot.z);
    this.pc.onGround = true;
    if (intro) this.model.playIntro();
    this.escortFor(ch, spot);
  }

  /**
   * What stands beside the hero on the title screen, if the weapon it starts with has something to
   * show there (weapons.js: showcase; Shadow Soldiers raise a soldier to stand guard). One already
   * there for the same weapon stays put (a skin was changed, or the hero picked again); any other is
   * sent away, and sinks out of sight as the new one rises. They are drawn by sync.
   */
  escortFor(ch, spot) {
    const def = WEAPON_BY_ID[ch.weapon];
    const list = this.escorts || (this.escorts = []);
    let kept = false;
    for (const s of list) {
      if (s.out >= 0) continue;
      if (s.def === def) kept = true;
      else s.out = 0;
    }
    if (kept || !def || !def.showcase) return;
    // at the hero's shoulder on the open side of the frame (the camera's left, toward the menu) and
    // a step behind, so the hero stays in front; on the other side if that ground is blocked or uneven
    const E = ESCORT;
    const place = (side) => {
      const x = spot.x + Math.cos(spot.az) * side * E.side - Math.sin(spot.az) * E.back;
      const z = spot.z - Math.sin(spot.az) * side * E.side - Math.cos(spot.az) * E.back;
      return { x, y: this.world.surfaceAt(x, z, spot.y + 1.5), z, side };
    };
    const clear = (p) => Math.abs(p.y - spot.y) < 0.5 && !this.world.pointInBox(p.x, p.y + 1, p.z, 0.4);
    let p = place(-1);
    if (!clear(p) && clear(place(1))) p = place(1);
    // facing the lens, turned a little in toward the hero
    list.push({ def, x: p.x, y: p.y, z: p.z, yaw: spot.az + Math.PI - p.side * E.turn, t: 0, out: -1 });
  }

  /** A run left from the pause menu still pays out what it earned. */
  bankRun() {
    if ((this.state === 'pause' || this.state === 'choice' || this.state === 'wait' || this.state === 'dev') && !this.practice && !this.duel && this.runTime > 1) this.finishRecords(false);
  }

  startRun(charId) {
    let ch = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
    if (!heroUnlocked(this.save.meta, ch)) ch = CHARACTERS[0];
    ch = this.heroFor(ch);
    this.audio.unlock();
    this.bankRun();
    this.resetRun(ch);
    this.model.setCharacter(ch, this.skinFor(ch.id));
    this.run.weapons.push(makeWeapon(WEAPON_BY_ID[ch.weapon]));
    this.applyStats(true);
    this.leaveTitleShot();
    this.loadStage(0);
    this.ui.buildBar();
    this.ui.show(null);
    this.play();
    this.ui.toast('Find the boss gate', '#c77dff', 'It is the purple marker on the rim of the minimap.');
  }

  /**
   * Halo World: a run whose three stages are rings (ring.js). There is no gate to find: run all
   * the way round, and the boss shrine rises just past the start line. Counts as a run like any other.
   */
  startHalo(charId) {
    let ch = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
    if (!heroUnlocked(this.save.meta, ch)) ch = CHARACTERS[0];
    ch = this.heroFor(ch);
    this.audio.unlock();
    this.bankRun();
    this.resetRun(ch);
    this.halo = true;
    this.model.setCharacter(ch, this.skinFor(ch.id));
    this.run.weapons.push(makeWeapon(WEAPON_BY_ID[ch.weapon]));
    this.applyStats(true);
    this.leaveTitleShot();
    this.loadStage(0);
    this.ui.buildBar();
    this.ui.show(null);
    this.play();
    this.ui.toast('Run the ring', '#8cf0ff', 'Go all the way round, either way. The boss shrine rises past the start line when you get back to it.');
  }

  /** Halo World: count laps, and raise the boss shrine once one is made. */
  haloUpdate() {
    const hr = this.haloRun;
    if (!hr || !this.world.ring) return;
    hr.lap = lapsOf(this.pc.pos.x, hr.x0);
    hr.best = Math.max(hr.best, Math.abs(hr.lap));
    if (hr.done || Math.abs(hr.lap) < 1) return;
    const dir = Math.sign(hr.lap);
    if (this.coop && !this.versus.host) {
      // co-op: the host's game raises the shrine for both (coop.js), so the joiner's lap is only
      // reported. Should the partner leave before answering, the run is this game's own again and
      // the next frame raises it here.
      if (!hr.asked) this.versus.coop.lapped(dir);
      hr.asked = true;
      return;
    }
    this.raiseShrine(dir, true);
    if (this.coop) this.versus.coop.lapped(dir); // the partner's game raises it too
  }

  /**
   * Halo World: the ring is circled, going `dir` (+1 or -1), and the boss shrine rises past the
   * start line on that side, on the lap this hero is on. `mine`: this player came round, not a co-op partner.
   */
  raiseShrine(dir, mine) {
    const hr = this.haloRun;
    if (!hr || hr.done || !this.world.ring) return;
    hr.done = true;
    hr.dir = dir;
    const s = gateSiteFor(this.world, dir, this.pc.pos.x);
    const o = this.objects.add('gate', s.x, s.y, s.z);
    o.mesh.rotation.y = Math.atan2(-dir, 0); // its face to whoever is coming round
    this.fx.burst(s.x, s.y + 3, s.z, 0xc77dff, 40, 9, 0.9, 6, 2, 0.5);
    this.fx.ring(s.x, s.y + 0.3, s.z, 1, 14, 0.6, 0xc77dff, 'zthick');
    this.camShake(0.5);
    this.audio.play('roar', 0.7, 0.8);
    this.audio.play('shrine', 0.8, 0.6);
    if (mine) this.ui.banner('THE RING IS CIRCLED', `The boss shrine has risen ${HALO.GATE_AHEAD} m ahead, past the start line.`, '#c77dff');
    else this.ui.banner('YOUR PARTNER CIRCLED THE RING', `The boss shrine has risen ${HALO.GATE_AHEAD} m past the start line, ${Math.round(Math.hypot(s.x - this.pc.pos.x, s.z - this.pc.pos.z))} m from you.`, '#c77dff');
  }

  /**
   * A seeded run: the maps and the card dice come from `cfg.seed`, and the run is scored for its
   * board (seeded.js). It is played level so that two players' scores can be compared: every hero
   * is open, the Workshop is left out and the threat stays where it starts. `cfg` is
   * { seed, hero, threat }; a seeded run that is on can be passed back in to start it again.
   */
  startSeeded(cfg) {
    this.audio.unlock();
    this.bankRun();
    const sr = makeSeedRun(cfg);
    const ch = heroAs(CHARACTERS.find((c) => c.id === sr.hero) || CHARACTERS[0], sr.loadout);
    this.resetRun(ch, true);
    this.seeded = sr;
    this.threat = sr.threat;
    const store = this.save.seeded;
    sr.ladder = ladderOf(boardFor(store, sr));
    store.last = { seed: sr.seed, hero: sr.hero, loadout: sr.loadout, threat: sr.threat };
    this.persist();
    this.model.setCharacter(ch, this.skinFor(ch.id));
    this.run.weapons.push(makeWeapon(WEAPON_BY_ID[ch.weapon]));
    this.applyStats(true);
    this.leaveTitleShot();
    this.loadStage(0);
    this.ui.buildBar();
    this.ui.show(null);
    this.play();
    const top = sr.ladder[sr.ladder.length - 1];
    this.ui.toast(`Seed ${sr.seed}`, '#35e0c8', top ? `Score to beat: ${top.score.toLocaleString('en-US')} (${top.me ? 'your best' : top.name}). Workshop upgrades are off.` : 'No score on this seed yet. Workshop upgrades are off.');
  }

  /** Start the run that is on over again: the same course, the same seed, or a new run of the ordinary kind. */
  restart() {
    const id = this.run.character.id;
    if (this.practice) this.startPractice(id);
    else if (this.seeded) this.startSeeded(this.seeded);
    else if (this.halo) this.startHalo(id);
    else this.startRun(id);
  }

  /** A seeded run's score so far. */
  seedScore() {
    return this.seeded ? scoreOf({ kills: this.kills, level: this.level, bosses: this.run.bosses, bonus: this.seeded.bonus }) : 0;
  }

  /**
   * Put a seeded run's result on its board, and make the code that passes it on. Returns what the
   * end screen shows: { result, best, before, beaten, ahead, challenge }, where `beaten` are the
   * rivals this run got past, `ahead` is the lowest of their scores still above it and `challenge`
   * is what encodeChallenge takes: the player's best on the board, which may be an earlier run's.
   * A run the dev toolkit touched has no score: { dev: true }.
   */
  recordSeeded() {
    const sr = this.seeded;
    if (this.run.dev) return { dev: true, seed: sr.seed };
    const store = this.save.seeded;
    const result = { score: this.seedScore(), level: this.level, kills: this.kills, bosses: this.run.bosses, secs: Math.floor(this.runTime) };
    const { best, before } = recordResult(store, sr, result, Date.now());
    const rivals = sr.ladder.filter((r) => !r.me);
    return {
      seed: sr.seed,
      result,
      best,
      before,
      beaten: rivals.filter((r) => result.score > r.score),
      ahead: rivals.find((r) => result.score <= r.score) || null,
      challenge: { seed: sr.seed, hero: sr.hero, loadout: sr.loadout, threat: sr.threat, ...boardFor(store, sr).mine, name: store.name },
    };
  }

  /** The movement practice course: no timer, no horde, no rewards. Training dummies stand in the yard. */
  startPractice(charId) {
    let ch = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0];
    if (!heroUnlocked(this.save.meta, ch)) ch = CHARACTERS[0];
    ch = this.heroFor(ch);
    this.audio.unlock();
    this.bankRun();
    this.resetRun(ch);
    this.practice = true;
    this.threat = THREAT_DEFAULT; // the dummies are what the course says they are
    this.station = null;
    this.model.setCharacter(ch, this.skinFor(ch.id));
    this.run.weapons.push(makeWeapon(WEAPON_BY_ID[ch.weapon]));
    this.applyStats(true);
    this.leaveTitleShot();
    this.loadStage(0, makePracticeWorld());
    this.cam.yaw = -Math.PI / 2; // the course runs along +X
    this.ui.buildBar();
    this.ui.show(null);
    this.play();
    this.ui.banner('PRACTICE COURSE', 'No timer and no horde. Walk up to a station to see what it trains. Pause to leave.', '#39b8ff');
  }

  // ---------------------------------------------------------------- versus and co-op (the match itself is versus.js and coop.js)

  /** A co-op run is on: two players in one stage, and a run like any other for the save. */
  get coop() {
    return this.vsMode === 'coop';
  }

  /** A 1v1 match is on: the Workshop is off, the cards come from the match seed, nothing is recorded. */
  get duel() {
    return !!this.vsMode && this.vsMode !== 'coop';
  }

  /** Co-op: this player's hero is down, waiting for the partner. */
  get downed() {
    return this.vsMode === 'coop' && this.versus.coop.down;
  }

  /**
   * A match begins. Every hero is open. In the 1v1 modes the Workshop is left out and nothing is
   * recorded or paid: both players start level. A co-op run counts like a run of your own. The
   * stage is loaded by vsStage, round by round.
   */
  startVersus(charId, mode) {
    const ch = this.heroFor(CHARACTERS.find((c) => c.id === charId) || CHARACTERS[0]);
    this.audio.unlock();
    this.bankRun();
    this.resetRun(ch, mode !== 'coop');
    this.vsMode = mode;
    this.halo = !!this.versus.halo; // the host picked Halo World's rings: every stage of the match is one
    // a co-op run is played at the threat the host picked in the lobby; a 1v1 match is always Standard
    this.threat = mode === 'coop' ? threatIndex(this.versus.threat) : THREAT_DEFAULT;
    this.model.setCharacter(ch, this.skinFor(ch.id));
    this.run.weapons.push(makeWeapon(WEAPON_BY_ID[ch.weapon]));
    this.applyStats(true);
    this.leaveTitleShot();
    this.ui.buildBar();
    this.ui.show(null);
    this.play();
  }

  /** A round's stage, built from the match seed (so both players get the same one). The build is kept; health is not. */
  vsStage(round, world) {
    this.loadStage(this.vsMode === 'war' ? 0 : round % THEMES.length, world);
    this.applyStats();
    this.hp = this.stats.maxHp;
    this.shield = this.stats.shield;
    this.invulnT = 0;
    this.hurtCd = 0;
  }

  /** A round is decided: the field empties. Whoever killed the boss gets what it dropped. */
  vsRoundOver(loot) {
    this.enemies.clear();
    this.proj.clear();
    this.zones.clear();
    if (loot) this.pickups.magnetAll();
  }

  /** The match is over. `info` is Versus.summary(): { sub, rows, linked }. `won` is null for a draw. */
  vsEnd(won, info) {
    this.state = 'dead';
    this.wantPlay = false;
    this.input.unlock();
    this.ui.setResumeHint(false);
    this.ui.openVsEnd(won, info);
  }

  /**
   * High Score Challenge: this player's run is over and the rival's is not. The end screen comes up
   * (`first`) and then follows the rival's score until the match is decided. `info` is Versus.waitInfo().
   */
  vsWait(info, first) {
    if (first) {
      this.state = 'dead';
      this.wantPlay = false;
      this.input.unlock();
      this.ui.setResumeHint(false);
    }
    this.ui.vsWait(info, first);
  }

  /** From the result screen back to the lobby, the link kept. */
  vsLobby() {
    this.toTitle(true);
    if (!this.versus.again()) this.versus.leave(); // the rival has gone: back to the linking screen
    else this.previewCharacter(this.versus.me.hero);
    this.ui.openVersus();
  }

  /**
   * The dice for card offers. In a match they come from the match seed, a fresh set for the n-th
   * offer of each kind, so both players are rolled the same level-ups, boons and chests. A seeded
   * run draws its own the same way from its seed.
   */
  dice(kind) {
    return this.duel ? this.versus.dice(kind) : this.seeded ? seedDice(this.seeded, kind) : this.rnd;
  }

  /**
   * The other player's figure. A 1v1 rival is in another copy of the stage: see-through, with no
   * shadow. A co-op partner is really here: solid.
   */
  syncGhost(dt) {
    const gh = this.versus.ghost;
    const on = gh.show && !!this.vsMode && this.state !== 'title';
    if (!on) {
      if (this.ghostModel) this.ghostModel.group.visible = false;
      return;
    }
    let m = this.ghostModel;
    if (!m) m = this.ghostModel = new PlayerModel(this.scene, this.fx);
    const solid = this.coop;
    if (m.solid !== solid) {
      m.solid = solid;
      m.shadows = solid; // for the gear it puts on later, too
      m.mat.transparent = !solid;
      m.mat.opacity = solid ? 1 : 0.5;
      m.mat.depthWrite = solid;
      m.mat.emissive.setRGB(solid ? 0 : 0.04, solid ? 0 : 0.3, solid ? 0 : 0.42);
      m.mat.needsUpdate = true;
      this.ghostHero = null; // the shadows are set again below
    }
    // in the skin the other player wears (one this game does not know is drawn as the hero's own
    // look), and dressed for the loadout they play it in until they say what they hold
    const { hero, skin, loadout } = this.versus.them;
    if (this.ghostHero !== hero + '/' + skin + '/' + loadout) {
      this.ghostHero = hero + '/' + skin + '/' + loadout;
      m.setCharacter(heroAs(CHARACTERS.find((c) => c.id === hero) || CHARACTERS[0], loadout), skin);
      m.group.traverse((o) => {
        o.castShadow = solid;
        o.receiveShadow = solid;
      });
    }
    m.group.visible = true;
    m.wear(this.versus.rival.gear); // null until the other game says what it holds: then its hero's own weapon
    m.update(dt, gh, gh.x, gh.y, gh.z, gh.yaw);
    this.lay(m, solid && this.versus.rival.down);
  }

  /** A hero who is down lies flat. */
  lay(model, on) {
    model.group.rotation.x = on ? -Math.PI / 2 : 0;
    if (on) model.group.position.y += 0.3;
  }

  // ---------------------------------------------------------------- co-op (coop.js says when; this is what happens)

  /** Who the boss is after: this game's hero, or in co-op each player in turn. */
  aimAt(e) {
    return this.coop ? this.versus.coop.target(e) : this.pc;
  }

  /** Both players move on to stage n of the run. */
  coopStage(n, world) {
    if (this.state === 'dead') {
      // still on the win screen when the portal took both: the run goes on
      this.ui.show(null);
      this.play();
    }
    this.loop = Math.floor(n / THEMES.length);
    this.run.stages++;
    this.loadStage(n % THEMES.length, world);
    this.heal(this.stats.maxHp * 0.35);
    this.audio.play('pad', 0.8);
  }

  /** Both players are down: the run is over, and is recorded and paid like any other. */
  coopEnd() {
    this.state = 'dead';
    this.wantPlay = false;
    this.input.unlock();
    this.ui.setResumeHint(false);
    const reward = this.finishRecords(false);
    const linked = !!this.versus.link;
    const foot = [{ label: 'Title', ghost: linked, onClick: () => this.toTitle() }];
    if (linked) foot.unshift({ label: 'Back to lobby', onClick: () => this.vsLobby() });
    this.ui.openEnd(false, `Both of you fell in ${this.world.theme.name} after ${Math.floor(this.runTime / 60)} min ${Math.floor(this.runTime % 60)} s.`, foot, reward, { title: 'BOTH DOWN', rows: this.versus.coop.rows() });
  }

  /** The partner has gone: left, lost, or back in the lobby. From here the run is this player's own. */
  coopSolo(why, wasDown) {
    if (!this.coop) return;
    this.vsMode = null;
    this.enemies.dropRemotes();
    this.ui.toast(why, '#ff8a8a', 'The run goes on alone.');
    if (wasDown) this.die(); // nobody is left to help
  }

  /** Leave a co-op run for the lobby with the link kept. The run is banked; the partner plays on alone. */
  coopQuit() {
    this.versus.coop.quit();
    this.vsLobby();
  }

  /** "Back to lobby" on an end screen, while a partner from an earlier co-op run is still linked. */
  lobbyButton() {
    return this.versus.phase === 'over' && this.versus.link ? [{ label: 'Back to lobby', ghost: true, onClick: () => this.vsLobby() }] : [];
  }

  /** The joiner's side: the host's game says the stage boss is dead. */
  coopBossDead() {
    const b = this.enemies.boss;
    const gate = this.objects.gate;
    if (b ? !b.remote : !gate || gate.portal) return;
    // a boss this game never got to see still opens the portal
    const e = b || { x: gate.x, y: gate.y, z: gate.z, h: 6, def: BOSSES[this.stage % BOSSES.length], remote: true };
    e.alive = false;
    this.bossDead(e);
  }

  /** Damage a partner's weapons did to one of this game's enemies, and the push that came with it. */
  partnerHit(e, dmg, kx, kz) {
    if (!e.alive) return;
    e.kx += kx;
    e.kz += kz;
    if (dmg <= 0) return;
    e.hp -= dmg;
    e.flash = 0.09;
    if (e.hp <= 0) this.killEnemy(e, null, true);
  }

  /** The partner's game says one of its enemies, shown here, is dead. It pays out here as well. */
  remoteDied(e) {
    if (!e.alive) return;
    e.alive = false;
    this.enemies.remotes.delete(e.rid);
    this.dropLoot(e);
    this.fx.burst(e.x, e.y + e.h * 0.5, e.z, e.elite ? 0xffc23a : 0xd8e6c8, e.elite ? 30 : 7, 5, 0.4);
  }

  practiceUpdate(dt) {
    const p = this.pc.pos;
    const world = this.world;
    // name the station the player has just walked into
    let at = null;
    for (const st of world.stations || []) if (Math.abs(p.x - st.x) < st.rx && Math.abs(p.z - st.z) < st.rz) at = st;
    if (at && at !== this.station) this.ui.toast(at.title, '#39b8ff', at.text((a) => this.input.label(a)));
    this.station = at;
    // training dummies: they stand still, do no harm, and come back
    for (const d of world.dummies || []) {
      if (d.e && d.e.alive && d.e.id === d.id) continue;
      d.t = (d.t === undefined ? 0 : d.t) - dt;
      if (d.t > 0) continue;
      d.t = 3;
      const e = this.enemies.spawn(d.type, d.x, d.z, { tag: { left: Infinity }, hpMul: d.hpMul || 1 });
      e.speed = 0;
      e.dmg = 0;
      e.atkCd = Infinity;
      e.shootCd = Infinity;
      d.e = e;
      d.id = e.id;
    }
    // a fall off the course puts you back at the start
    if (Math.hypot(p.x, p.z) > world.half - 22) this.pc.teleport(world.spawn.x, world.spawn.y + 0.1, world.spawn.z);
  }

  loadStage(index, world = null) {
    this.stage = index;
    const seed = 1 + Math.floor(this.rnd() * 1e6);
    // a seeded run's stages come from its seed: the three of the first pass, then those of each loop
    this.world = world || (this.seeded ? seedWorld(this.seeded, this.loop * THEMES.length + index) : this.halo ? new RingWorld(seed, index % THEMES.length).generate() : new World(seed, index % THEMES.length).generate());
    this.buildScene();
    this.pc.world = this.world;
    const keepStamina = this.pc.mods.staminaMax;
    this.pc.reset();
    this.pc.stamina = keepStamina;
    this.pc.teleport(this.world.spawn.x, this.world.spawn.y + 0.1, this.world.spawn.z);
    this.enemies.clear();
    this.proj.clear();
    this.zones.clear();
    this.pickups.clear();
    this.objects.build(this.world);
    this.objects.chestsOpened = 0;
    this.director.reset();
    this.stageTime = 0;
    this.run.reviveUsed = false;
    this.cam.yaw = 0;
    this.cam.pitch = -0.2;
    for (const w of this.run.weapons) w.lx = undefined;
    this.haloRun = null;
    if (this.world.ring) {
      // the run sets off along the ring, and the lap is counted from the start line (a Horde War has no boss to raise)
      this.cam.yaw = -Math.PI / 2;
      this.cam.pitch = -0.05;
      if (this.vsMode !== 'war') this.haloRun = { x0: this.world.spawn.x, lap: 0, best: 0, done: false, dir: 0, asked: false };
    }
    // a high score run is a run: it names its stages (the first one's banner is the match's)
    if (!this.practice && (!this.duel || this.vsMode === 'score')) {
      const what = this.world.ring ? `Halo World, stage ${index + 1} of 3. Run all the way round the ring to raise the boss shrine.` : `Stage ${index + 1} of 3. Find the gate before the timer runs out.`;
      this.ui.banner(this.world.theme.name.toUpperCase(), what, '#ffffff');
    }
  }

  nextStageName() {
    return THEMES[(this.stage + 1) % THEMES.length].name;
  }

  nextStage() {
    if (this.coop) {
      this.versus.coop.portal(); // both players go together
      return;
    }
    // a high score run takes its stages from the match seed, so both players get the same maps; once it is over it stays put
    const scoreRun = this.vsMode === 'score';
    if (scoreRun && this.versus.phase !== 'play') return;
    let next = this.stage + 1;
    if (next >= THEMES.length) {
      next = 0;
      this.loop++;
    }
    this.run.stages++;
    this.loadStage(next, scoreRun ? this.versus.world(next) : null);
    this.heal(this.stats.maxHp * 0.35);
    this.audio.play('pad', 0.8);
  }

  // ---------------------------------------------------------------- state changes

  play() {
    this.input.clearEdges();
    if (this.noLock) {
      this.state = 'play';
      return;
    }
    this.wantPlay = true;
    this.state = 'play';
    this.input.lock();
    setTimeout(() => {
      if (this.wantPlay && !this.input.locked && this.state === 'play') {
        // the browser refused the lock (it does for about a second after Esc): wait for a click
        this.state = 'wait';
        this.ui.setResumeHint(true);
      }
    }, 250);
  }

  onLock(locked) {
    if (locked) {
      this.ui.setResumeHint(false);
      if (this.state === 'wait') this.state = 'play';
      this.last = performance.now();
    } else if (this.state === 'play' && !this.noLock) {
      this.pause();
    }
  }

  pause() {
    if (this.state !== 'play' && this.state !== 'wait') return;
    this.state = 'pause';
    this.wantPlay = false;
    this.pausedAt = performance.now();
    this.ui.setResumeHint(false);
    this.input.unlock();
    this.ui.openPause();
  }

  resume() {
    if (this.state === 'wait') {
      this.input.lock();
      return;
    }
    if (this.state !== 'pause') return;
    this.ui.show(null);
    this.play();
  }

  /** `keepLink` is for going back to the versus lobby; any other way to the title leaves the match and the lobby. */
  toTitle(keepLink = false) {
    if (!keepLink) this.versus.leave();
    this.bankRun();
    this.practice = false;
    this.vsMode = null;
    this.seeded = null;
    this.halo = false;
    this.haloRun = null;
    this.threat = threatIndex(this.settings.threat);
    this.state = 'title';
    this.wantPlay = false;
    this.input.unlock();
    this.enemies.clear();
    this.proj.clear();
    this.zones.clear();
    this.pickups.clear();
    this.ui.buildTitle();
    if (this.ui.syncThreat) this.ui.syncThreat();
    this.ui.show('title');
    if (this.world.ring) {
      // the title screen stands on a crater, not on a ring
      this.world = new World(7, 0).generate();
      this.pc.world = this.world;
      this.objects.clear();
      this.buildScene();
    }
    this.previewCharacter(this.ui.selected);
  }

  // ---------------------------------------------------------------- threat (the difficulty level; the numbers are THREAT in config.js)

  /** Why the threat level cannot be changed here and now. Empty when it can. */
  threatLock() {
    if (this.state === 'title') return '';
    if (this.practice) return 'The practice course has no horde.';
    if (this.seeded) return 'A seeded run keeps the threat it started on, so that scores on its board can be compared.';
    if (this.duel) return 'A 1v1 match is always played on Standard.';
    if (this.coop && !this.versus.host) return 'The host sets the threat.';
    return '';
  }

  /**
   * The player picks a threat level: on the title screen for the next run, in the pause menu for
   * the run that is on. In a co-op run the host's pick goes to both games. Returns true if it took.
   */
  setThreat(i) {
    i = threatIndex(i);
    if (this.threatLock()) return false;
    if (this.coop) return this.versus.setThreat(i);
    this.settings.threat = i;
    this.persist();
    this.applyThreat(i);
    return true;
  }

  /**
   * Put a threat level in force. What is already on the field stays as it was spawned; everything
   * the director raises from now on follows the new level. `say`: the other player chose it.
   */
  applyThreat(i, say = false) {
    i = threatIndex(i);
    const changed = i !== this.threat;
    this.threat = i;
    if (this.ui && this.ui.syncThreat) this.ui.syncThreat();
    if (changed && say) this.ui.toast(`Threat: ${THREAT[i].name}`, THREAT[i].color, 'The host changed it.');
  }

  /** What this run's shards are multiplied by: the pay of each threat level, weighted by the time played at it. */
  threatPay() {
    return this.run.pay > 0 && this.runTime > 0 ? this.run.pay / this.runTime : threatOf(this).shards;
  }

  onKey(code) {
    const inp = this.input;
    if (this.dev.open) return; // keys typed into the dev panel are not menu keys
    if (this.film) {
      // not the keys that take a screenshot, turn the sound down or switch windows
      if (!/^(F\d+|PrintScreen|Alt|Meta|Control|Shift|OS|Audio|Media)/.test(code)) this.skipFilm();
      return;
    }
    if (this.state === 'choice') {
      this.ui.key(inp.actionFor(code, 'menu'));
    } else if (this.state === 'play') {
      this.ui.trayKey(inp.actionFor(code, 'menu')); // the card tray is worked without leaving play
    } else if (this.state === 'pause') {
      if (inp.actionFor(code, 'game') === 'pause' && performance.now() - this.pausedAt > 350) this.resume();
    } else if (this.state === 'title') {
      if (inp.actionFor(code, 'menu') === 'start' && this.ui.current === 'title') this.startRun(this.ui.selected);
    }
  }

  openChoice(cfg) {
    this.state = 'choice';
    this.wantPlay = false;
    this.input.unlock();
    this.ui.openChoice(cfg);
  }

  closeChoice() {
    this.ui.choice = null;
    this.ui.show(null);
    this.play();
  }

  // ---------------------------------------------------------------- card offers

  /**
   * Hand the player a set of cards without stopping play. It sits in the tray at the left of the
   * screen until one is taken with the pick keys; sets that arrive meanwhile wait behind it.
   * `cfg` is what ui.openTray takes; its onPick must end in offerDone().
   */
  offer(cfg) {
    this.offers.push(cfg);
    this.nextOffer();
  }

  /** Fill an empty tray: shrine and chest cards first, then the level-ups still owed. */
  nextOffer() {
    if (this.ui.tray) return;
    const cfg = this.offers.shift() || (this.pendingLevels > 0 ? this.levelUpCards() : null);
    if (cfg) this.ui.openTray(cfg);
  }

  /** The cards on show are dealt with: bring on the next set, if one waits. */
  offerDone() {
    this.ui.closeTray();
    this.nextOffer();
  }

  /** How many sets of cards wait behind the one on show. */
  offersWaiting() {
    const t = this.ui.tray;
    return this.offers.length + this.pendingLevels - (t && t.level ? 1 : 0);
  }

  // ---------------------------------------------------------------- stats

  applyStats(fill = false) {
    const before = this.stats.maxHp;
    this.run.level = this.level;
    const s = (this.stats = computeStats(this.run));
    if (fill) {
      this.hp = s.maxHp;
      this.shield = s.shield;
    } else if (s.maxHp > before) {
      this.hp += s.maxHp - before;
    }
    this.hp = Math.min(this.hp, s.maxHp);
    const m = this.pc.mods;
    m.speed = s.moveSpeed;
    m.jump = s.jump;
    m.staminaMax = s.staminaMax;
    m.staminaRegen = s.staminaRegen;
    m.airJumps = s.airJumps;
    m.airDashes = s.airDashes;
    m.slideFriction = s.slideFriction;
    m.freeSlide = s.freeSlide;
    m.dragStart = s.dragStart;
    m.uphill = s.uphill;
    m.airAccel = s.airAccel;
    m.groundSpeed = s.groundSpeed;
    m.stilts = s.stomp > 0; // a hero who stomps is on stilts (Coil)
    this.hooks = {};
    for (const it of this.run.items) if (it.def.hook) this.hooks[it.def.hook] = it.count;
  }

  speedOver() {
    return Math.max(0, this.pc.hspeed - 8);
  }

  damageMul() {
    const s = this.stats;
    // Kite Tail, and Coil's own damage off the ground, while off it
    const air = this.pc.onGround ? 1 : (1 + 0.2 * (this.hooks.airDamage || 0)) * (1 + (s.airDamage || 0));
    // Coil's stomp chain (stomp.js)
    const stomps = 1 + (this.stompStacks || 0) * STILTS.STACK_DMG;
    // the Tome of Throngs, and Bobbin's own: more for every enemy close by
    const crowd = 1 + (s.crowd || 0) * (this.crowdN || 0);
    // Ruckus the Percussionist's Groove (beat.js)
    const swing = 1 + (s.swing || 0) * grooveOf(this);
    return s.damage * (1 + s.momentum * this.speedOver()) * (1 + this.hopStacks * 0.04) * air * stomps * crowd * swing;
  }

  attackSpeedMul() {
    const s = this.stats;
    // Ruckus's Groove: faster for every stack (beat.js)
    return s.attackSpeed * (1 + s.overclock * this.speedOver()) * (this.frenzyT > 0 ? 1.7 : 1) * (1 + (s.groove || 0) * grooveOf(this));
  }

  // ---------------------------------------------------------------- combat

  /**
   * Returns how many times the blow crit (0 for none, or for no blow at all). `crit` is the crit
   * chance it rolls with, the hero's own unless a weapon says otherwise (a Shadow Soldier cast again).
   */
  hitEnemy(e, dmg, w, kx, kz, knock, crit = this.stats.crit) {
    if (!e.alive || dmg <= 0) return 0;
    const s = this.stats;
    const blow = dmg;
    if (e.slowT > 0 && this.run.flags.shatter) dmg *= 1.25; // Absolute Zero
    if (e.wardT > 0) dmg *= 0.4; // a warded elite shrugs most of it off
    // Crit chance past 100% crits the crit ("overcrit"): every whole 100% is a sure crit, and what
    // is left over is the chance of one more on top. Each crit multiplies the blow by the crit
    // damage again, so at 215% and 2x crit damage a blow always does 4x, and 8x 15% of the time.
    let crits = Math.floor(crit);
    if (Math.random() < crit - crits) crits++;
    if (crits) dmg *= Math.pow(s.critDmg, crits);
    // the Tome of Echoes: the blow, crits and all, may land again a beat later; past 100%, twice
    if (s.echo > 0 && !this.echoing && !this.sharing) this.echo(e, blow * (crits ? Math.pow(s.critDmg, crits) : 1), w);
    if (this.cheats.oneHit) dmg = Math.max(dmg, e.hp);
    const dealt = Math.min(dmg, e.hp);
    if (w) w.dealt += dealt;
    e.hp -= dmg;
    e.flash = 0.09;
    const k = knock ? (knock * s.knockback) / e.mass : 0;
    if (e.remote) {
      // a co-op partner's enemy: its own game moves it, and says when a boss is dead
      this.versus.coop.hit(e, dmg, kx * k, kz * k);
      if (e.boss && e.hp < 1) e.hp = 1;
    } else if (k) {
      e.kx += kx * k;
      e.kz += kz * k;
    }
    this.fx.number(e.x, e.y + e.h + 0.3, e.z, dmg, crits);
    if (s.lifesteal > 0 && !this.sharing && Math.random() < s.lifesteal) this.heal(1);
    if (e.hp <= 0) this.killEnemy(e, w);
    else this.audio.play(crits ? 'crit' : 'hit', 0.5);
    if (e.seam) share(this, e, dealt); // sewn to others by Needle & Thread: they feel it too (seam.js)
    return crits;
  }

  /**
   * Roll for the echoes of a blow of `dmg` on enemy `e` (the `echo` stat): each is BEAT.ECHO of it,
   * one a beat after the other, and is charged to `w` as the blow was.
   */
  echo(e, dmg, w) {
    const chance = this.stats.echo;
    let n = Math.floor(chance);
    if (Math.random() < chance - n) n++;
    if (!n) return;
    const T = periodOf(this);
    for (let i = 1; i <= n; i++) this.echoes.push({ e, id: e.id, dmg: dmg * BEAT.ECHO, w, at: this.time + T * i });
    if (this.echoes.length > 600) this.echoes.splice(0, this.echoes.length - 600);
  }

  /** Land the echoes that are due. An echo never crits and never echoes; one whose enemy has died is dropped. */
  playEchoes() {
    const list = this.echoes;
    let keep = 0;
    this.echoing = true;
    try {
      for (let i = 0; i < list.length; i++) {
        const o = list[i];
        if (o.at > this.time) {
          list[keep++] = o;
          continue;
        }
        const e = o.e;
        if (!e.alive || e.id !== o.id) continue;
        this.fx.ring(e.x, e.y + e.h * 0.5, e.z, e.r * 0.5, e.r * 1.7, 0.22, 0xbfe6ff);
        this.hitEnemy(e, o.dmg, o.w, 0, 0, 0, 0);
      }
    } finally {
      this.echoing = false;
    }
    list.length = keep;
  }

  /** `partner`: a co-op partner's weapons did it, so the kill is theirs to count. */
  killEnemy(e, w, partner = false) {
    if (!e.alive) return;
    if (e.remote && e.boss) return; // the game that runs the boss says when it is dead
    e.alive = false;
    if (this.ability.def && this.ability.def.onKill) this.ability.def.onKill(this, this.ability, e);
    if (!partner) {
      this.kills++;
      if (w) w.kills++;
    }
    if (e.boss) {
      this.bossDead(e);
    } else if (!this.practice) {
      if (e.remote) this.enemies.remotes.delete(e.rid);
      else {
        this.enemies.died(e);
        if (this.coop) this.versus.coop.died(e); // the partner's copy of it pays out there
      }
      this.dropLoot(e);
      if (this.vsMode) this.versus.onKill(e);
      if (e.tag) this.objects.taggedKill(e.tag);
    }
    this.fx.burst(e.x, e.y + e.h * 0.5, e.z, e.elite ? 0xffc23a : 0xd8e6c8, e.elite || e.boss ? 30 : 7, 5, 0.4);
    this.audio.play('kill', 0.45);
  }

  /** What an ordinary enemy leaves where it fell. In co-op each game drops its own, so both players get theirs. */
  dropLoot(e) {
    const y = e.y + 0.3;
    const bonus = 1 + Math.floor(this.director.minutes() / 6);
    this.pickups.dropXp(e.x, y, e.z, e.xp * bonus);
    if (e.sent) return; // trouble a rival sent pays its XP and nothing else
    if (e.elite) {
      for (let i = 0; i < 8; i++) this.pickups.dropGold(e.x, y, e.z, 3 + this.stage * 2);
      if (Math.random() < 0.35) this.pickups.dropPower(e.x, y, e.z, this.rnd.pick(['magnet', 'blast', 'tonic', 'frenzy']));
    } else {
      if (Math.random() < 0.13) this.pickups.dropGold(e.x, y, e.z, 1 + Math.floor(Math.random() * 3));
      if (Math.random() < 0.004) this.pickups.dropPower(e.x, y, e.z, this.rnd.pick(['magnet', 'blast', 'tonic', 'frenzy']));
      else if (Math.random() < 0.012) this.pickups.dropPower(e.x, y, e.z, 'heart');
    }
  }

  bossDead(e) {
    this.run.bosses++;
    if (this.seeded) {
      // a seeded run is scored for what was left on the stage timer
      const bonus = clockBonus(this.stageTime);
      this.seeded.bonus += bonus;
      if (bonus > 0) this.ui.toast(`+${bonus.toLocaleString('en-US')} score`, '#35e0c8', 'For the time left on the stage timer.');
    }
    // co-op: said first, so the partner's game has cleared its own field before this one's sweep is reported
    if (this.coop && !e.remote) this.versus.coop.bossDown();
    this.enemies.removeBoss();
    this.camShake(0.9);
    this.audio.play('slam', 1);
    this.audio.play('levelup', 0.9);
    for (let i = 0; i < 40; i++) this.pickups.dropXp(e.x + (Math.random() - 0.5) * 8, e.y + 1, e.z + (Math.random() - 0.5) * 8, 4 + this.level);
    for (let i = 0; i < 20; i++) this.pickups.dropGold(e.x, e.y + 1, e.z, 6 + this.stage * 4);
    if (this.duel) {
      // a race: the kill takes the round, so no chests and no portal; the match moves both players on.
      // A high score run: the boss scores, and the run goes on as any run does, unless that was its third.
      this.versus.onBossDead();
      if (this.vsMode !== 'score' || this.versus.phase !== 'play') return;
    }
    if (this.coop) this.versus.coop.getUp('The boss is down.');
    this.objects.add('chest', e.x + 3, this.world.heightAt(e.x + 3, e.z), e.z, { free: true });
    this.objects.add('chest', e.x - 3, this.world.heightAt(e.x - 3, e.z), e.z, { free: true });
    // clear the field so the win has room to breathe
    this.enemies.clearing = true; // no parting shots from elites caught in the sweep
    for (const o of this.enemies.list) if (o.alive && !o.boss) this.killEnemy(o, null);
    this.enemies.clearing = false;
    this.objects.openPortal();
    const last = this.stage === THEMES.length - 1;
    this.ui.banner(`${e.def.name.toUpperCase()} FALLS`, last ? (this.world.ring ? 'The ring is quiet. For now.' : 'The crater is quiet. For now.') : 'The gate is now a portal. Loot up, then step through.', '#c8ff3e');
    if (last) this.endTimer = 3.5;
  }

  summonBoss(gate) {
    if (this.coop && !this.versus.host) {
      this.versus.coop.askBoss(); // the host's game runs the boss for both
      return;
    }
    if (this.world.ring) {
      // on a ring the boss lands on along the way the hero was going
      const dir = (this.haloRun && this.haloRun.dir) || 1;
      this.bossArrived(this.enemies.spawnBoss(gate.x + dir * 16, gate.z, this.stage));
      return;
    }
    const a = Math.atan2(-gate.z, -gate.x);
    this.bossArrived(this.enemies.spawnBoss(gate.x + Math.cos(a) * 14, gate.z + Math.sin(a) * 14, this.stage));
  }

  bossArrived(e) {
    this.ui.banner(e.def.name.toUpperCase(), 'Jump the shockwaves. Stay out of the red circles.', '#c77dff');
    this.audio.play('roar', 1);
    this.camShake(0.6);
  }

  hurtPlayer(dmg, src) {
    if (!this.simLive() || this.cheats.god || this.invulnT > 0 || this.downed) return;
    if (this.vsMode && this.versus.safe) return; // between rounds
    if (this.hurtCd > 0) {
      // still inside the grace the last blow bought. A crowd wears it down: each blow it turns away
      // shortens it, to a floor, so being swarmed hurts more often than being touched by one.
      this.hurtCd = Math.max(this.hurtMin || 0, this.hurtCd - HURT.PILE_ON);
      return;
    }
    const s = this.stats;
    const pl = this.pc.pos;
    if (s.evasion > 0 && Math.random() < s.evasion / (1 + s.evasion)) {
      this.fx.number(pl.x, pl.y + 2.2, pl.z, 'DODGE', 0, '#9fe8ff');
      return;
    }
    dmg *= 1 - s.armor / (0.75 + s.armor);
    this.hurtCd = HURT.GRACE;
    this.hurtMin = HURT.FLOOR;
    this.shieldDelay = 5;
    this.pc.hurtT = 0; // breaks sprint, like entering combat in Deadlock
    if (this.shield > 0) {
      const a = Math.min(this.shield, dmg);
      this.shield -= a;
      dmg -= a;
    }
    if (dmg > 0) {
      this.hp -= dmg;
      this.hurtFlash = 0.5;
      this.fx.number(pl.x, pl.y + 2.2, pl.z, dmg, 0, '#ff6a5a');
      this.audio.play('hurt', 0.8);
      this.camShake(0.25);
    } else {
      this.audio.play('hit', 0.8);
    }
    // thorns grow with the hero so they stay worth a slot late in a run
    if (src && s.thorns > 0 && src.alive) this.hitEnemy(src, s.thorns * (1 + this.level * 0.08) * this.damageMul(), null, 0, 0, 0);
    if (this.hp <= 0) {
      if (this.practice) {
        this.hp = s.maxHp;
      } else if (this.hooks.revive && !this.run.reviveUsed) {
        this.run.reviveUsed = true;
        this.hp = s.maxHp * 0.5;
        this.invulnT = 2;
        this.ui.toast('Guardian Charm saved you', '#ffb830');
        this.usePower('blast', true);
      } else if (this.run.revives > 0) {
        // the Workshop's Borrowed Time: once per run
        this.run.revives--;
        this.hp = s.maxHp * 0.5;
        this.invulnT = 2;
        this.ui.toast('Borrowed Time saved you', '#ffb830');
        this.usePower('blast', true);
      } else this.die();
    }
  }

  heal(v) {
    this.hp = Math.min(this.stats.maxHp, this.hp + v);
  }

  die() {
    this.hp = 0;
    if (this.vsMode) {
      this.versus.onDeath(); // the match decides what a death costs
      return;
    }
    this.state = 'dead';
    this.wantPlay = false;
    this.input.unlock();
    const reward = this.finishRecords(false);
    this.ui.openEnd(
      false,
      `Overrun in ${this.world.theme.name} after ${Math.floor(this.runTime / 60)} min ${Math.floor(this.runTime % 60)} s.`,
      [
        { label: 'Try again', onClick: () => this.restart() },
        ...this.lobbyButton(),
        ...this.seededButton(),
        { label: 'Title', ghost: true, onClick: () => this.toTitle() },
      ],
      reward,
    );
  }

  /** "Seeded runs" on the end screen of a seeded run: back to the screen with its board. */
  seededButton() {
    if (!this.seeded) return [];
    return [
      {
        label: 'Seeded runs',
        ghost: true,
        onClick: () => {
          this.toTitle();
          this.ui.openSeeded();
        },
      },
    ];
  }

  win() {
    this.state = 'dead';
    this.wantPlay = false;
    this.input.unlock();
    const reward = this.finishRecords(true);
    this.ui.openEnd(
      true,
      'All three bosses are down. You can stop here, or step through the portal and loop back in with everything tougher.',
      [
        {
          label: 'Keep going',
          onClick: () => {
            this.ui.show(null);
            this.play();
          },
        },
        ...(this.coop ? [{ label: 'Back to lobby', ghost: true, onClick: () => this.coopQuit() }] : this.lobbyButton()),
        ...this.seededButton(),
        { label: 'Title', ghost: true, onClick: () => this.toTitle() },
      ],
      reward,
      this.coop ? { rows: this.versus.coop.rows() } : undefined,
    );
  }

  /**
   * Write the run into the saved records and pay out its shards. Can run more than once in a run
   * (the win screen, then a later death after "Keep going"): the run is counted once and only the
   * shards earned since the last call are paid. Returns { gain, total, unlocked: [heroes] }, and
   * for a seeded run `seeded`: what recordSeeded returned.
   */
  finishRecords(won) {
    if (this.practice || this.duel) return { gain: 0, total: 0, unlocked: [] };
    const seeded = this.seeded ? this.recordSeeded() : null; // a score goes on its board whatever the run pays
    // a run the dev toolkit touched leaves the save alone (unless the toolkit is told otherwise)
    if (this.dev.voids(this.run)) return { gain: 0, total: 0, unlocked: [], dev: true, seeded };
    const r = this.save.records;
    const run = this.run;
    if (!run.recorded) r.runs++;
    r.bestLevel = Math.max(r.bestLevel, this.level);
    r.bestKills = Math.max(r.bestKills, this.kills);
    r.bosses += run.bosses - (run.bossesRecorded || 0);
    run.bossesRecorded = run.bosses;
    run.recorded = true;
    if (won && !run.won) {
      run.won = true;
      r.wins = (r.wins || 0) + 1;
    }
    const meta = this.save.meta;
    const total = shardsFor({ kills: this.kills, level: this.level, bosses: run.bosses, seconds: this.runTime, stages: run.stages, won: !!run.won }, (1 + metaPerks(meta).shardMul) * this.threatPay());
    const gain = Math.max(0, total - run.shards);
    run.shards = Math.max(run.shards, total);
    meta.shards += gain;
    meta.earned += gain;
    const unlocked = unlockByFeats(meta, r);
    this.persist();
    return { gain, total: run.shards, unlocked, seeded };
  }

  camShake(v) {
    this.cam.shake = Math.max(this.cam.shake, v);
  }

  // ---------------------------------------------------------------- economy / progression

  gainXp(v) {
    this.xp += v * this.stats.xp;
    this.audio.xp();
    const before = this.level;
    while (this.xp >= this.xpNeed) {
      this.xp -= this.xpNeed;
      this.level++;
      this.xpNeed = xpForLevel(this.level);
      this.pendingLevels++;
    }
    if (this.level > before) this.audio.play('levelup', 0.7);
  }

  addGold(v) {
    this.gold += v * this.stats.gold * (1 + this.greed * 0.2);
    this.audio.play('gold', 0.5);
  }

  usePower(kind, silent = false) {
    const pl = this.pc.pos;
    if (kind === 'heart') {
      this.heal(this.stats.maxHp * 0.1);
      this.audio.play('power', 0.5, 1.4);
      return;
    }
    if (kind === 'magnet') this.pickups.magnetAll();
    else if (kind === 'tonic') this.heal(this.stats.maxHp * 0.35);
    else if (kind === 'frenzy') this.frenzyT = 9;
    else if (kind === 'blast') {
      const dmg = 70 + this.level * 9;
      this.fx.ring(pl.x, pl.y + 0.3, pl.z, 2, 48, 0.7, 0xff7a3c, 'zthick');
      this.camShake(0.6);
      this.audio.play('slam', 1);
      for (const e of this.enemies.list) {
        if (!e.alive || Math.hypot(e.x - pl.x, e.z - pl.z) > 48) continue;
        this.hitEnemy(e, e.boss ? e.maxHp * 0.04 : dmg, null, 0, 0, 0);
      }
    }
    if (!silent) {
      this.ui.toast(POWER_NAMES[kind], '#' + POWER_COLORS[kind].toString(16).padStart(6, '0'), '', icon(POWER_ICON[kind]));
      this.audio.play('power', 0.8);
    }
  }

  /** A golden statue's buff (one of STATUE_BUFFS), kept for the rest of the run. */
  takeStatue(buff) {
    const st = this.run.statues || (this.run.statues = {});
    st[buff.id] = (st[buff.id] || 0) + 1;
    this.applyStats();
    this.ui.toast(`Golden statue: +1% ${buff.label}`, '#ffc83a', '', icon(buff.icon, '✦'));
  }

  /** How many golden statues have been broken this run. */
  statuesFound() {
    let n = 0;
    for (const id in this.run.statues || {}) n += this.run.statues[id];
    return n;
  }

  giveItem(def) {
    const have = this.run.items.find((i) => i.def === def);
    if (have) have.count++;
    else this.run.items.push({ def, count: 1 });
    this.applyStats();
    this.ui.buildBar();
    this.ui.toast(def.name, RARITIES[def.rarity].color, def.desc, icon(def.id, def.icon));
  }

  /** Build three level-up offers from the weapons and tomes the run can still take or improve. */
  makeOffers() {
    const run = this.run;
    const rnd = this.dice('level' + (this.level - this.pendingLevels + 1));
    const luck = this.stats.luck;
    const pool = [];
    const ownW = new Set(run.weapons.map((w) => w.def.id));
    const ownT = new Set(run.tomes.map((t) => t.def.id));
    const ban = run.banished;
    // tomes that would let a weapon the run holds evolve come up more often
    const wanted = new Set(run.weapons.filter((w) => !w.evo).map((w) => EVOLUTIONS[w.def.id].tome));
    const evoHint = (def) => `<span class="hint">Evolves into ${EVOLUTIONS[def.id].name} at level ${EVO_LEVEL} with the ${TOME_BY_ID[EVOLUTIONS[def.id].tome].name}</span>`;
    // a loadout's weapon is its hero's alone (data.js: LOADOUTS), and is never dealt
    if (run.weapons.length < GAME.WEAPON_SLOTS) for (const def of WEAPONS) if (!ownW.has(def.id) && !ban.has('w:' + def.id) && !LOADOUT_WEAPONS.has(def.id)) pool.push({ kind: 'newW', def, w: 1 });
    for (const w of run.weapons) {
      // an evolution that is ready is all but certain to be on the table
      if (canEvolve(w, ownT)) pool.push({ kind: 'evo', weapon: w, w: 60 });
      else pool.push({ kind: 'upW', weapon: w, w: 3.2 });
    }
    if (run.tomes.length < GAME.TOME_SLOTS) for (const def of TOMES) if (!ownT.has(def.id) && !ban.has('t:' + def.id)) pool.push({ kind: 'newT', def, w: (def.weight === undefined ? 1 : def.weight) * 0.75 * (wanted.has(def.id) ? 1.8 : 1) });
    for (const t of run.tomes) pool.push({ kind: 'upT', tome: t, w: 2.6 });
    // +1 projectile is on the table only when this level's roll comes up Legendary
    const legendary = RARITIES[RARITIES.length - 1];
    if (rollRarity(rnd, luck) === legendary) pool.push({ kind: 'proj', w: PROJECTILE_CARD.w });

    const offers = [];
    for (let i = 0; i < 3 && pool.length; i++) {
      const o = weightedPick(rnd, pool, (x) => x.w);
      pool.splice(pool.indexOf(o), 1);
      if (o.kind === 'newW') {
        const d = o.def;
        offers.push({
          icon: icon(d.id, d.icon),
          title: d.name,
          kind: 'New weapon',
          rarity: RARITIES[2],
          rarityLabel: 'New',
          lines: [d.desc, evoHint(d)],
          banKey: 'w:' + d.id,
          apply: () => run.weapons.push(makeWeapon(d)),
        });
      } else if (o.kind === 'evo') {
        const w = o.weapon;
        const evo = EVOLUTIONS[w.def.id];
        offers.push({
          icon: icon(w.def.id, w.def.icon),
          title: evo.name,
          kind: `Evolution of ${w.def.name}`,
          rarity: RARITIES[4],
          rarityLabel: 'Evolution',
          lines: [`<b>${evo.desc}</b>`],
          apply: () => {
            evolveWeapon(w, run);
            this.ui.banner(evo.name.toUpperCase(), `${w.def.name} has evolved.`, RARITIES[4].color);
            this.audio.play('shrine', 0.8, 1.4);
          },
        });
      } else if (o.kind === 'upW') {
        const w = o.weapon;
        const rar = rollRarity(rnd, luck);
        const ch = rollWeaponUpgrade(rnd, w, rar);
        offers.push({
          icon: icon(w.def.id, w.def.icon),
          title: weaponName(w),
          kind: `Weapon · level ${w.level} → ${w.level + 1}`,
          rarity: rar,
          lines: w.evo ? ch.map((c) => `<b>${c.text}</b>`) : [...ch.map((c) => `<b>${c.text}</b>`), evoHint(w.def)],
          apply: () => {
            for (const c of ch) c.apply(w.s);
            w.level++;
          },
        });
      } else if (o.kind === 'proj') {
        const p = PROJECTILE_CARD;
        offers.push({
          icon: icon(p.icon, p.glyph),
          title: p.title,
          kind: 'No slot',
          rarity: legendary,
          lines: [`<b>+${p.v}</b> projectile on every weapon`, '<span class="hint">Not a tome: takes no slot</span>'],
          // kept with the shrine boons: a plain stat total, added in by computeStats
          apply: () => {
            run.boons[p.stat] = (run.boons[p.stat] || 0) + p.v;
          },
        });
      } else {
        const def = o.kind === 'newT' ? o.def : o.tome.def;
        const rar = rollRarity(rnd, luck);
        const v = def.per * rar.mul;
        const lvl = o.kind === 'newT' ? 0 : o.tome.level;
        offers.push({
          icon: icon(def.id, def.icon),
          title: def.name,
          kind: o.kind === 'newT' ? 'New tome' : `Tome · level ${lvl} → ${lvl + 1}`,
          rarity: rar,
          rarityLabel: o.kind === 'newT' ? 'New · ' + rar.name : rar.name,
          lines: [`<b>${def.fmt(v)}</b> ${def.label}`, ...run.weapons.filter((w) => !w.evo && EVOLUTIONS[w.def.id].tome === def.id).map((w) => `<span class="hint">Lets ${w.def.name} evolve at level ${EVO_LEVEL}</span>`)],
          banKey: o.kind === 'newT' ? 't:' + def.id : undefined,
          apply: () => {
            if (o.kind === 'newT') run.tomes.push({ def, level: 1, value: v });
            else {
              o.tome.level++;
              o.tome.value += v;
            }
          },
        });
      }
    }
    return offers;
  }

  /**
   * The cards for the oldest level-up still owed, as a set for the tray. Drawn when the tray is
   * ready for them, not when the level was gained, so they reflect what the run holds by then.
   */
  levelUpCards() {
    this.applyStats();
    const offers = this.makeOffers();
    const redraw = () => this.ui.openTray(this.levelUpCards());
    const done = () => {
      this.pendingLevels--;
      this.applyStats();
      this.ui.buildBar();
      this.offerDone();
    };
    return {
      level: true,
      title: 'LEVEL UP',
      sub: `Level ${this.level - this.pendingLevels + 1}`,
      cards: offers,
      onPick: (i) => {
        offers[i].apply();
        done();
      },
      // banish: strike a new weapon or tome from this run's level-ups and draw three fresh cards
      canBanish: (i) => this.run.banishes > 0 && !!offers[i].banKey,
      onBanish: (i) => {
        if (this.run.banishes <= 0 || !offers[i].banKey) return;
        this.run.banishes--;
        this.run.banished.add(offers[i].banKey);
        this.ui.toast(`${offers[i].title} banished`, '#ff8a8a', 'It will not be offered again this run.');
        redraw();
      },
      foot: [
        {
          label: `Reroll (${this.run.rerolls})`,
          action: 'reroll',
          onClick: () => {
            if (this.run.rerolls <= 0) {
              this.audio.play('denied', 0.5);
              return;
            }
            this.run.rerolls--;
            this.audio.play('ui', 0.8);
            redraw();
          },
        },
        {
          label: `Banish (${this.run.banishes})`,
          action: 'banish',
          onClick: () => this.ui.toggleBanish(),
        },
        {
          label: 'Skip for 15 gold',
          action: 'skip',
          onClick: () => {
            this.gold += 15;
            this.audio.play('gold', 0.5);
            done();
          },
        },
      ],
    };
  }

  /** Cards from a rally shrine. `chain` is how many legs in a row were made on the way to it. */
  offerBoons(chain = 0) {
    const boons = rollBoons(this.dice('boon'), this.stats.luck, chain);
    this.offer({
      title: 'SHRINE BOON',
      sub: chain > 0 ? `Chain ×${chain}: better odds. A permanent boon, and it uses no tome slot.` : 'A permanent boon. It uses no tome slot.',
      cards: boons.map((b) => ({ icon: icon(BOON_ICON[b.boon.stat] || 'boon', '✦'), title: b.boon.label, kind: 'Shrine boon', rarity: b.rarity, lines: [`<b>${b.boon.fmt(b.v)}</b> ${b.boon.label}`] })),
      onPick: (i) => {
        this.run.boons[boons[i].boon.stat] += boons[i].v;
        this.applyStats();
        this.offerDone();
      },
    });
  }

  offerItems(title, n, minRarity) {
    const items = [];
    const rnd = this.dice('prize');
    for (let tries = 0; items.length < n && tries < 40; tries++) {
      const it = rollItem(rnd, this.stats.luck, minRarity);
      if (!items.includes(it)) items.push(it);
    }
    this.offer({
      title: title.toUpperCase(),
      sub: 'Take one.',
      cards: items.map((it) => ({ icon: icon(it.id, it.icon), title: it.name, kind: 'Item', rarity: RARITIES[it.rarity], lines: [it.desc] })),
      onPick: (i) => {
        this.giveItem(items[i]);
        this.offerDone();
      },
    });
  }

  openShop(o) {
    if (!o.stock) {
      o.stock = [];
      const rnd = this.dice('shop');
      for (let tries = 0; o.stock.length < 3 && tries < 40; tries++) {
        const it = rollItem(rnd, this.stats.luck + 0.15, 0);
        if (!o.stock.includes(it)) o.stock.push(it);
      }
    }
    const tier = 1 + this.stage * 0.3 + this.loop;
    const price = (it) => Math.round(ITEM_PRICES[it.rarity] * tier);
    const restock = Math.round(12 * (1 + (o.restocks || 0)) * tier);
    this.openChoice({
      title: 'PEDDLER',
      sub: o.stock.length ? `You have ${Math.floor(this.gold)} gold.` : `Sold out. You have ${Math.floor(this.gold)} gold: a new cart costs ${restock}.`,
      cards: o.stock.map((it) => ({ icon: icon(it.id, it.icon), title: it.name, kind: `Item · ${price(it)} gold`, rarity: RARITIES[it.rarity], lines: [it.desc], disabled: this.gold < price(it) })),
      onPick: (i) => {
        const it = o.stock[i];
        this.gold -= price(it);
        o.stock.splice(i, 1);
        this.giveItem(it);
        this.audio.play('chest', 0.7);
        this.closeChoice();
      },
      foot: [
        {
          label: `New stock for ${restock} gold`,
          action: 'reroll',
          onClick: () => {
            if (this.gold < restock) {
              this.audio.play('denied', 0.5);
              return;
            }
            this.gold -= restock;
            o.restocks = (o.restocks || 0) + 1;
            o.stock = null;
            this.audio.play('gold', 0.7);
            this.openShop(o);
          },
        },
        { label: 'Leave', action: 'skip', onClick: () => this.closeChoice() },
      ],
    });
  }

  // ---------------------------------------------------------------- per-frame

  frame(now) {
    requestAnimationFrame(this.frame);
    const real = Math.max(0, (now - this.last) / 1000);
    const dt = Math.min(0.05, real);
    this.last = now;
    this.watchFrameRate(real);
    this.fpsAcc += dt;
    this.fpsN++;
    if (this.fpsAcc >= 0.5) {
      this.fps = Math.round(this.fpsN / this.fpsAcc);
      this.fpsAcc = 0;
      this.fpsN = 0;
    }
    // the dev toolkit's time scale: slow motion is one shorter step, fast forward is several whole ones
    const t0 = performance.now();
    const ts = this.timeScale;
    const n = Math.max(1, Math.round(ts));
    for (let i = 0; i < n; i++) this.step((dt * ts) / n);
    const t1 = performance.now();
    this.draw();
    this.dev.frame(real, t1 - t0, performance.now() - t1);
  }

  /** Draw the frame as last synced: scene, bloom, grade. */
  draw() {
    SHARED.uTime.value = this.gfxTime;
    this.post.render(this.scene, this.camera, this.gfxTime);
  }

  /**
   * Is the simulation running? In play, and in a versus match also behind the menu, the shop and a
   * lost mouse: a match has two clocks to keep together, so neither stops.
   */
  simLive() {
    const st = this.state;
    return st === 'play' || (!!this.vsMode && this.versus.running && (st === 'pause' || st === 'wait' || st === 'choice'));
  }

  /** One frame of simulation + scene sync, without the final draw call (tests call this directly). */
  step(dt) {
    const inp = this.input;
    this.gfxTime += dt; // wind, clouds and glows keep moving in menus
    if (this.film) return void this.filmStep(dt);
    this.versus.update(dt); // keep-alives, countdowns and round changes; may load a stage or end the match
    if (this.simLive()) {
      if (this.state === 'play') {
        const s = this.settings;
        this.cam.look(inp.mdx, inp.mdy * (s.invertY ? -1 : 1), s.sens * 0.0022);
        inp.mdx = inp.mdy = 0;
      } else inp.clearEdges(); // a key pressed in a menu is not a jump saved up for later
      if (this.vsMode && this.versus.frozen) {
        inp.clearEdges(); // the 3-2-1 before a round: look around, nothing else
      } else {
        this.acc += dt;
        let n = 0;
        while (this.acc >= GAME.TICK && n < 8) {
          this.tick(GAME.TICK);
          this.acc -= GAME.TICK;
          n++;
        }
        if (n === 8) this.acc = 0;
        this.update(dt);
      }
    } else if (this.state === 'title') {
      inp.clearEdges();
    }
    this.sync(this.simLive() || this.state === 'title' ? dt : 0);
  }

  /** While the window is hidden and a rival is linked, run the frames the browser is not asking for. */
  backgroundStep() {
    if (!document.hidden || this.versus.phase === 'off') return;
    const now = performance.now();
    let left = Math.min(2, (now - this.last) / 1000);
    this.last = now;
    while (left > 0.001) {
      const dt = Math.min(0.05, left);
      this.step(dt);
      left -= dt;
    }
  }

  tick(dt) {
    const inp = this.input;
    const pc = this.pc;
    const ti = this._ti || (this._ti = {});
    // in a match the game runs on behind a menu, with the hero's hands off the controls; a downed hero does not move either
    const on = this.state === 'play' && !this.downed;
    ti.mx = on ? (inp.down('right') ? 1 : 0) - (inp.down('left') ? 1 : 0) : 0;
    ti.mz = on ? (inp.down('forward') ? 1 : 0) - (inp.down('back') ? 1 : 0) : 0;
    ti.yaw = this.cam.yaw;
    ti.jump = on && inp.down('jump');
    ti.jumpPressed = inp.take('jump') && on;
    ti.crouch = on && inp.down('crouch');
    ti.crouchPressed = inp.take('crouch') && on;
    ti.dashPressed = inp.take('dash') && on;
    ti.dash = on && inp.down('dash'); // held: on Aaron's anchor line it is a jet of steam
    ti.pitch = this.cam.pitch || 0;
    ti.autoHop = this.settings.autoHop;
    if (this.cheats.stamina) pc.stamina = pc.mods.staminaMax;
    // the beat (beat.js): it runs for everyone, and Ruckus's moves are judged against it
    stepBeat(this, dt);
    if (this.cheats.noclip) {
      ti.fast = inp.down('dash');
      noclipStep(pc, ti, this.cam.pitch, dt);
      return;
    }
    // Hush's Dash throws her dummy, or swaps her to him (natter.js): it never dashes her
    if (ti.dashPressed && this.stats.puppet > 0) {
      ti.dashPressed = false;
      shift(this);
    }
    pc.step(dt, ti);
    if (pc.events.length) {
      for (const e of pc.events) this.moveEvent(e);
      pc.events.length = 0;
    }
    // Coil coming down on an enemy, or on her trampoline (stomp.js)
    if (this.stats.stomp > 0 && !this.downed) stomp(this);
  }

  moveEvent(e) {
    const pc = this.pc;
    const p = pc.pos;
    const fx = this.fx;
    const au = this.audio;
    // Ruckus: a move on the beat rings out a note (beat.js)
    if (this.stats.beat > 0) heard(this, e.type);
    switch (e.type) {
      case 'jump':
        au.play('jump', 0.5, 1 + Math.min(8, e.hops) * 0.04);
        fx.dust(p.x, p.y + 0.08, p.z, 4, 1.4, 0.7, 0.42, 0.4);
        if (this.hooks.hopStacks) this.hopStacks = Math.min(10, e.hops);
        this.run.bestHops = Math.max(this.run.bestHops, e.hops);
        break;
      case 'airjump':
        au.play('airjump', 0.6);
        fx.ring(p.x, p.y, p.z, 0.3, 1.4, 0.25, 0xffffff);
        break;
      case 'walljump': {
        au.play('walljump', 0.6);
        fx.dust(p.x - e.nx * 0.4, p.y + 0.6, p.z - e.nz * 0.4, 8, 2.2, 1.2, 0.5, 0.5);
        if (this.hooks.wallNova) {
          const dmg = 26 * this.damageMul() * this.hooks.wallNova;
          fx.ring(p.x, p.y + 0.5, p.z, 0.5, 5, 0.3, 0xc8ff3e, 'zthick');
          this.enemies.forRadius(p.x, p.z, 5, (o, d) => {
            const k = d > 0.01 ? 1 / d : 0;
            this.hitEnemy(o, dmg, null, (o.x - p.x) * k, (o.z - p.z) * k, 7);
          });
        }
        break;
      }
      case 'dash':
      case 'airdash':
        au.play('dash', 0.6);
        this.dashId++;
        if (this.hooks.dashPhase) this.invulnT = Math.max(this.invulnT, 0.4);
        break;
      case 'dashjump':
        au.play('dashjump', 0.7);
        fx.ring(p.x, p.y + 0.1, p.z, 0.5, 2.6, 0.3, 0x39b8ff);
        fx.number(p.x, p.y + 2.3, p.z, 'DASH JUMP', 0, '#39b8ff');
        break;
      case 'downdash':
        au.play('downdash', 0.6);
        break;
      case 'land': {
        au.play('land', clamp(e.impact / 14, 0.25, 1));
        fx.dust(p.x, p.y + 0.08, p.z, e.slam ? 18 : 5 + Math.min(8, Math.floor(e.impact / 3)), e.slam ? 5 : 1.5 + e.impact * 0.12, e.slam ? 1.6 : 0.8, e.slam ? 0.9 : 0.55, e.slam ? 0.8 : 0.55);
        if (e.slam) fx.ring(p.x, p.y + 0.1, p.z, 0.4, 3.2, 0.3, 0xffffff);
        if (e.slam) this.camShake(0.3);
        if (this.hooks.landShock && (e.slam || e.impact > 13)) {
          const R = 3 + e.impact * 0.14;
          const dmg = (14 + e.impact * 2.4) * this.damageMul() * this.hooks.landShock;
          fx.ring(p.x, p.y + 0.2, p.z, 0.5, R, 0.35, 0xff9a3c, 'zthick');
          au.play('boom', 0.6);
          this.enemies.forRadius(p.x, p.z, R, (o, d) => {
            const k = d > 0.01 ? 1 / d : 0;
            this.hitEnemy(o, dmg, null, (o.x - p.x) * k, (o.z - p.z) * k, 8);
          });
        }
        break;
      }
      case 'slide':
        au.play('slide', 1);
        break;
      case 'mantle':
        au.play('mantle', 0.6);
        break;
      case 'superglide':
        au.play('dashjump', 0.6, 1.3);
        fx.number(p.x, p.y + 2.3, p.z, 'SUPERGLIDE', 0, '#c8ff3e');
        break;
      case 'mantleglide':
        fx.number(p.x, p.y + 2.3, p.z, 'MANTLE GLIDE', 0, '#c8ff3e');
        break;
      case 'pad':
        au.play('pad', 0.8);
        fx.ring(p.x, p.y + 0.2, p.z, 0.5, 3, 0.35, 0x35e0c8);
        break;
      case 'bounce':
        // Coil's stilts throwing her off the ground again: a soft twang and a puff of dust
        au.play('jump', 0.22, 1.5);
        fx.dust(p.x, p.y + 0.06, p.z, 2, 0.8, 0.4, 0.35, 0.3);
        break;
      case 'launch':
        // and out of wound springs
        au.play('pad', 0.5 + e.k * 0.4, 0.85 + e.k * 0.3);
        fx.dust(p.x, p.y + 0.08, p.z, 6 + Math.round(e.k * 8), 1.6, 0.9, 0.5, 0.5);
        if (e.k > 0.25) fx.ring(p.x, p.y + 0.15, p.z, 0.4, 1.5 + e.k * 2, 0.3, 0xffc83a);
        if (e.k >= 1) fx.number(p.x, p.y + 2.6, p.z, 'LAUNCH', 0, '#ffc83a');
        break;
      case 'throw':
        // Hush throws Natter (natter.js)
        au.play('swing', 0.5, 1.25);
        break;
      case 'swap':
        // and swaps to him: she twirls away where she was and spins out of a puff where he was
        // (playermodel.js: swapped draws all of it; natter.js has already given her the boost)
        au.play('poof', 0.7);
        au.play('twirl', 0.6);
        this.model.swapped(e, p);
        break;
      case 'denied':
        au.play('denied', 0.5);
        break;
      case 'vent': {
        // Aaron's gear blows a burst of steam out behind him, the other way from where it drives him
        au.play('steam', 0.6);
        for (let i = 0; i < 9; i++) {
          const k = 4 + Math.random() * 4;
          fx.puff(p.x - e.dx * 0.3, p.y + 0.9, p.z - e.dz * 0.3, 0xf2f6fa, -e.dx * k + (Math.random() - 0.5) * 2, -e.dy * k + (Math.random() - 0.5) * 2, -e.dz * k + (Math.random() - 0.5) * 2, 0.5, 0, 0.42);
        }
        break;
      }
    }
  }

  update(dt) {
    const pc = this.pc;
    const p = pc.pos;
    const s = this.stats;
    const inp = this.input;
    this.time += dt;
    this.runTime += dt;
    this.run.pay = (this.run.pay || 0) + threatOf(this).shards * dt;
    if (!this.practice) {
      this.stageTime += dt;
      if (!this.vsMode && this.tipIndex < TIPS.length && this.runTime >= TIPS[this.tipIndex][0]) {
        const tip = TIPS[this.tipIndex++][1]((a) => inp.label(a), this);
        if (tip && this.save.records.runs < 3) this.ui.toast(tip[0], '#39b8ff', tip[1]);
      }
    }

    const down = this.downed; // co-op: out of the fight until the partner comes
    if (inp.take('interact') && !down) this.objects.interact();
    if (inp.take('send') && this.vsMode === 'war' && !this.versus.sendAttack()) this.audio.play('denied', 0.4);
    if (inp.take('pause')) {
      this.pause();
      return;
    }

    // upkeep
    if (this.hp > 0) this.hp = Math.min(s.maxHp, this.hp + s.regen * dt);
    this.shieldDelay -= dt;
    if (this.shieldDelay <= 0 && this.shield < s.shield) this.shield = Math.min(s.shield, this.shield + s.shield * 0.25 * dt);
    this.frenzyT -= dt;
    this.invulnT -= dt;
    this.hurtCd -= dt;
    this.hurtMin -= dt;
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    if (pc.onGround && pc.groundTime > 0.35 && !pc.sliding) this.hopStacks = 0;
    // [DL] sprint is an out-of-combat bonus: any enemy close by counts as combat
    if (this.enemies.nearest(p.x, p.z, 11)) pc.hurtT = Math.min(pc.hurtT, 1.5);
    const hs = pc.hspeed;
    if (hs > this.run.topSpeed) this.run.topSpeed = hs;

    // --- hero ability
    const ab = this.ability;
    ab.cd -= dt;
    if (this.cheats.cooldown && ab.cd > 0) ab.cd = 0;
    if (inp.take('ability') && ab.def && !down) {
      // an ability holding on to something (Aaron's anchor) lets go of it, cooldown or not
      if (ab.def.release && ab.def.release(this, ab)) {
        // let go
      } else if (ab.cd <= 0 && ab.def.use(this, ab) !== false) {
        ab.cd = ab.def.cd * s.abilityCd;
        this.audio.play('power', 0.5, 0.8);
      } else this.audio.play('denied', 0.4);
    }
    if (ab.t > 0) {
      ab.t -= dt;
      if (ab.def.tick) ab.def.tick(this, ab, dt);
    }
    if (ab.def && ab.def.upkeep) ab.def.upkeep(this, ab, dt);
    this.overdriveT -= dt;
    const od = this.overdriveT > 0; // Overdrive
    pc.mods.speed = s.moveSpeed * (od ? 1.3 : 1);
    pc.mods.staminaRegen = s.staminaRegen * (od ? 4 : 1);
    pc.mods.slideFriction = s.slideFriction;
    // an ability that changes how the hero moves while it lasts (Cold Snap's ice)
    if (ab.def && ab.def.move) ab.def.move(this, ab, pc.mods);

    if (this.haloRun) this.haloUpdate();
    if (this.practice) this.practiceUpdate(dt);
    else if (!this.cheats.noSpawn && !(this.vsMode && this.versus.safe) && !down) this.director.update(dt);
    // Hush's dummy: his flight and mending, and where he heckles from, for the horde to hunt (natter.js)
    if (s.puppet > 0) stepNatter(this, dt);
    this.decoy = decoyOf(this);
    // Bobbin's thread: paid out behind her, and pulled tight when she crosses it (thread.js)
    if (s.thread > 0) stepThread(this, dt);
    // the crowd round the hero, counted now and then
    this.crowdT -= dt;
    if (this.crowdT <= 0) {
      this.crowdT = CROWD.EVERY;
      let n = 0;
      if (s.crowd > 0) this.enemies.forRadius(p.x, p.z, CROWD.R, () => n++);
      this.crowdN = Math.min(CROWD.MAX, n);
    }
    if (this.echoes.length) this.playEchoes();
    this.enemies.update(dt);
    if (!down) for (const w of this.run.weapons) w.def.update(w, this, dt);
    this.proj.update(dt);
    this.zones.update(dt);
    this.pickups.update(dt);
    this.objects.update(dt);

    // --- item hooks that run continuously
    if (this.hooks.dashDamage && pc.dashT >= 0) {
      const dmg = 22 * this.damageMul() * this.hooks.dashDamage;
      const id = this.dashId;
      this.enemies.forRadius(p.x, p.z, 2.3, (e) => {
        if (e.dashHit === id || Math.abs(e.y - p.y) > 3) return;
        e.dashHit = id;
        this.hitEnemy(e, dmg, null, -pc.dashDz, pc.dashDx, 8);
      });
    }
    if (this.hooks.slideWake && pc.sliding && hs > 6) {
      this.wakeT -= dt;
      if (this.wakeT <= 0) {
        this.wakeT = 0.15;
        const dmg = 6 * this.damageMul() * this.hooks.slideWake * (hs / 10);
        this.enemies.forRadius(p.x, p.z, 2.1, (e) => {
          if (Math.abs(e.y - p.y) < 2.5) this.hitEnemy(e, dmg, null, 0, 0, 0);
        });
      }
    }
    // Snik & Tusk: faster than 14 m/s the boar gores whatever is in front of him
    if (s.gore > 0 && !down) gore(this);

    // --- movement feedback particles
    const fx = this.fx;
    if (pc.sliding && pc.onGround && Math.random() < dt * 42) fx.dust(p.x + (Math.random() - 0.5) * 0.5, p.y + 0.06, p.z + (Math.random() - 0.5) * 0.5, 1, 0.8, 0.9, 0.5, 0.5);
    if (pc.dashT >= 0 && Math.random() < dt * 90) fx.puff(p.x, p.y + 0.4 + Math.random() * 1.2, p.z, this.invulnT > 0 ? 0xb97aff : 0x9fd8ff, 0, 0, 0, 0.28);
    if (hs > 13 && Math.random() < dt * (hs - 8) * 3) fx.puff(p.x + (Math.random() - 0.5) * 0.6, p.y + 0.2 + Math.random() * 0.8, p.z + (Math.random() - 0.5) * 0.6, hs > 20 ? 0xc8ff3e : 0xffffff, 0, 0, 0, 0.3);
    if (pc.wallSliding && Math.random() < dt * 30) fx.dust(p.x - pc.wallNx * 0.4, p.y + 1, p.z - pc.wallNz * 0.4, 1, 0.5, 0.2, 0.38, 0.4);

    if (this.endTimer > 0) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) {
        this.win();
        return;
      }
    }
    if (this.pendingLevels > 0) this.nextOffer();
  }

  /**
   * The title screen's camera: a long lens on the chosen hero in three-quarter view, lit from the
   * sun's side, standing right of centre so the menu has the left of the frame.
   */
  titleShot(dt, px, py, pz) {
    const cam = this.camera;
    const world = this.world;
    const T = TITLE;
    const spot = this.titleSpot || (this.titleSpot = this.findTitleSpot());
    const az = spot.az + Math.sin(this.gfxTime * 0.21) * 0.07;
    const cx = px + Math.sin(az) * T.dist;
    const cz = pz + Math.cos(az) * T.dist;
    const cy = Math.max(py + T.eye + Math.sin(this.gfxTime * 0.17) * 0.04, world.heightAt(cx, cz) + 0.35);
    // the hero turns a little toward the light, away from the lens
    this.model.update(dt, this.pc, px, py, pz, spot.az - T.turn + Math.PI);
    cam.position.set(cx, cy, cz);
    this.cam.target.set(px, py + T.aim, pz);
    cam.lookAt(this.cam.target);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const shift = w >= 900 ? T.shift : 0;
    const key = `${w}x${h}:${shift}`;
    if (this.titleView !== key || cam.fov !== T.fov) {
      this.titleView = key;
      cam.fov = T.fov;
      cam.setViewOffset(w, h, -shift * w, 0, w, h); // also rebuilds the projection
      SHARED.uNear.value.set(2.6, 4.3); // a lens this low would otherwise look through a wall of grass
    }
  }

  /**
   * Where the title hero stands and where the camera goes (`az`: its compass angle from the
   * hero). Wanted: level open ground in the sun near the spawn, nothing between the lens and the
   * hero, the sun over the camera's shoulder, and as much sky behind as the crater wall allows.
   */
  findTitleSpot() {
    const world = this.world;
    const b = this.builder;
    const T = TITLE;
    const sd = b.look.sun.dir;
    const sunAz = Math.atan2(sd[0], sd[2]);
    const sp = world.spawn;
    let best = { x: sp.x, y: sp.y, z: sp.z, az: sunAz + 0.6 };
    let bestScore = Infinity;
    const busy = [...world.sites, ...world.pads, ...world.kickers];
    for (let ring = 0; ring <= 4; ring++) {
      const count = ring ? 4 + ring * 4 : 1;
      for (let q = 0; q < count; q++) {
        const pa = (q / count) * TAU + ring * 0.4;
        const px = sp.x + Math.sin(pa) * ring * 3.2;
        const pz = sp.z + Math.cos(pa) * ring * 3.2;
        const py = world.heightAt(px, pz);
        // level, clear of masonry and of anything a run will put there
        let uneven = 0;
        for (let i = 0; i < 4; i++) uneven = Math.max(uneven, Math.abs(world.heightAt(px + Math.sin(i * 1.5708) * 1.3, pz + Math.cos(i * 1.5708) * 1.3) - py));
        if (ring && (uneven > 0.4 || world.pointInBox(px, py + 1, pz, 1.6) || busy.some((o) => Math.hypot(o.x - px, o.z - pz) < 5))) continue;
        const shade = Math.max(0, b.gridAt(b.ceil, px, pz) - py - 0.3); // metres of the hero a hill's shadow covers
        const here = shade * 0.5 + ring * 0.02;
        for (let off = -1.3; off <= 1.75; off += 0.1) {
          const a = sunAz + off;
          const sa = Math.sin(a);
          const ca = Math.cos(a);
          let clear = true;
          for (let i = 1; i <= 12 && clear; i++) {
            const t = (T.dist + 1.5) * (i / 12);
            if (world.heightAt(px + sa * t, pz + ca * t) > py + T.eye - 0.1 || world.pointInBox(px + sa * t, py + 1, pz + ca * t, 0.5)) clear = false;
          }
          if (!clear) continue;
          // how high the land stands behind the hero, across the part of the frame the menu leaves open
          const ex = px + sa * T.dist;
          const ez = pz + ca * T.dist;
          const lift = Math.max(0, world.heightAt(ex, ez) + 0.35 - (py + T.eye)); // ground that would push the lens up
          const ey = py + T.eye + lift;
          let rise = 0;
          for (const phi of [-0.14, 0.1, 0.34]) {
            const dx = -sa * Math.cos(phi) + ca * Math.sin(phi);
            const dz = -ca * Math.cos(phi) - sa * Math.sin(phi);
            let top = -1;
            for (let t = T.dist + 1; t < 280; t += t < 40 ? 2 : 6) {
              const x = ex + dx * t;
              const z = ez + dz * t;
              if (Math.abs(x) >= world.half || Math.abs(z) >= world.half) break;
              top = Math.max(top, (b.gridAt(b.vis, x, z) - ey) / t);
            }
            rise += Math.atan(top) / 3;
          }
          const score = here + rise + lift * 0.5 + Math.abs(off - 0.6) * 0.09;
          if (score < bestScore) {
            bestScore = score;
            best = { x: px, y: py, z: pz, az: a };
          }
        }
      }
    }
    return best;
  }

  /** Back to the chase camera's centred, wide view. */
  leaveTitleShot() {
    if (!this.titleView) return;
    this.titleView = null;
    SHARED.uNear.value.set(0.8, 2.3);
    this.camera.clearViewOffset();
    this.camera.fov = this.cam.baseFov;
    this.camera.updateProjectionMatrix();
  }

  /** Co-op: where a downed hero lies. The ring is where the partner has to stand, and it fills as they do. */
  reviveMark(batch, x, y, z, f) {
    const R = COOP.REVIVE_RADIUS;
    batch.add('zring', x, y + 0.15, z, R, 1, R, 0, 0, 0, 0xff5a5a);
    if (f > 0) batch.add('zdisc', x, y + 0.17, z, R * f, 1, R * f, 0, 0, 0, 0xc8ff3e);
    batch.add('beam', x, y + 2, z, 1.2, 40, 1.2, 0, 0, 0, 0xff5a5a); // seen from across the stage
  }

  /** Push simulation state into the scene (player model, camera, instanced batches, HUD). */
  sync(dt) {
    const pc = this.pc;
    const a = this.simLive() ? clamp(this.acc / GAME.TICK, 0, 1) : 1;
    const px = lerp(pc.prevPos.x, pc.pos.x, a);
    const py = lerp(pc.prevPos.y, pc.pos.y, a);
    const pz = lerp(pc.prevPos.z, pc.pos.z, a);
    // the hero wears every weapon it holds; on the title screen, the one it starts with
    this.model.wear(this.state === 'title' ? null : this.run.weapons);
    // Kai on his ice, up on his board
    this.model.ride = this.state !== 'title' && !this.downed && !!this.ability.riding;
    // Snik thrown up off Tusk's back (Hog Launch), or Tusk up out of Snik's hands (Hog Toss), and how high
    this.model.perch = this.state !== 'title' && !this.downed ? this.ability.perch || this.ability.toss || 0 : 0;
    // and the bolts each of Tusk's crossbows has shot, so the one that shoots kicks
    this.model.loosed(this.state === 'title' ? null : this.run.weapons.find((w) => w.def.id === 'crossbows'));
    // Aaron on his anchor line: where it is bitten in
    this.model.line = this.state !== 'title' && !this.downed ? pc.tether : null;
    // Hush's dummy, off her arm or not (natter.js)
    this.model.puppet = this.state !== 'title' ? this.natter : null;
    // Ruckus's beat: his drum and cymbals keep it (on the title screen they keep their own)
    this.model.beat = this.state !== 'title' && this.stats.beat > 0 ? bandOf(this).clock : -1;
    if (this.state === 'title') this.titleShot(dt, px, py, pz);
    else {
      this.model.stopIntro(); // a flourish is for the title screen
      this.escorts = null; // and so is what stands beside the hero (escortFor): the next title screen raises it afresh
      this.model.update(dt, pc, px, py, pz, this.cam.yaw);
      this.cam.update(dt, px, py, pz, pc.crouching, pc.hspeed, this.world);
    }
    this.lay(this.model, this.state !== 'title' && this.downed);
    this.syncGhost(dt);
    this.camera.updateMatrixWorld();
    if (this.world.ring) {
      ringCentre(this.camera.position.x);
      ringFrame(this.builder, this.world, this.camera);
    }
    this.builder.update(this.camera, this.viewHeight || 720);
    SHARED.uPlayer.value.set(px, py, pz);
    const fxp = this.post.fx;
    const playing = this.state !== 'title';
    fxp.speed = playing ? clamp((pc.hspeed - 13) / 16, 0, 1) : 0;
    fxp.hurt = playing ? clamp(this.hurtFlash * 2, 0, 1) : 0;
    // the hero glows red for a moment when hit. Set here, every frame, and not in the run's step:
    // a killing blow turns it on and then the step stops running, so the title screen would
    // otherwise show the hero still red.
    this.model.flash(playing && this.hurtFlash > 0.35);
    fxp.lowHp = playing && this.downed ? 1 : playing && this.hp > 0 ? clamp(1 - this.hp / (this.stats.maxHp * 0.3), 0, 1) : 0;

    const batch = this.fx.batch;
    batch.begin();
    if (this.state !== 'title') {
      this.proj.draw(batch);
      this.zones.draw(batch);
      this.pickups.draw(batch);
      this.objects.draw(batch, this.time);
      this.enemies.draw(batch);
      // a ring on the ground under the other player's figure, so it can be picked out of a crowd
      const gh = this.versus.ghost;
      if (this.vsMode && gh.show) {
        const fallen = this.coop && this.versus.rival.down;
        batch.add('zring', gh.x, gh.y + 0.12, gh.z, 0.9, 1, 0.9, 0, this.time, 0, fallen ? 0xff5a5a : 0x35e0c8);
        if (fallen) this.reviveMark(batch, gh.x, gh.y, gh.z, this.versus.rival.rev);
      }
      if (this.downed) this.reviveMark(batch, px, py, pz, this.versus.coop.revive);
      // Halo World: the towers at the ends of the start line send up light, seen from all the way round
      if (this.world.ring) for (const p of this.world.pylons) batch.add('beam', p.x, p.y, p.z, 2.4, 90, 2.4, 0, 0, 0, HALO_BEAM);
      for (const w of this.run.weapons) if (w.def.draw) w.def.draw(w, this, batch);
      if (this.ability.def && this.ability.def.draw) this.ability.def.draw(this, this.ability, batch);
    } else if (this.escorts) {
      // what stands beside the hero on the title screen (escortFor), until it has sunk out of sight
      for (let i = this.escorts.length - 1; i >= 0; i--) if (this.escorts[i].def.showcase(this, this.escorts[i], dt, batch)) this.escorts.splice(i, 1);
    }
    this.fx.update(dt, this.camera);
    batch.end();
    this.enemies.render(dt);
    if (this.state !== 'title') this.ui.hud(dt);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  try {
    window.MEGALOCK = new Game();
  } catch (err) {
    console.error(err);
    document.getElementById('ui').innerHTML = `<div style="padding:40px;font:16px system-ui;color:#fff">MegaLock could not start: ${String(err && err.message ? err.message : err)}.<br>It needs a browser with WebGL 2.</div>`;
  }
});

export { Game, BOSSES };
