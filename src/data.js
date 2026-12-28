// Game data: rarities, characters, tomes (stat books), items, shrine boons, and the stat math.
// All names and characters here are original to this project.

import { weightedPick } from './util.js';
import { MOVE, BEAT } from './config.js';

export const RARITIES = [
  { id: 'common', name: 'Common', mul: 1.0, color: '#c3cad6', w: 62 },
  { id: 'uncommon', name: 'Uncommon', mul: 1.2, color: '#63d86b', w: 24 },
  { id: 'rare', name: 'Rare', mul: 1.4, color: '#4fb0ff', w: 9.5 },
  { id: 'epic', name: 'Epic', mul: 1.6, color: '#b97aff', w: 3.6 },
  { id: 'legendary', name: 'Legendary', mul: 2.0, color: '#ffb830', w: 0.9 },
];

// Damage from standing in a crowd (the `crowd` stat): how close an enemy has to be to count (m), the
// most that do, and how often they are counted (s)
export const CROWD = { R: 8, MAX: 20, EVERY: 0.2 };

/** Luck shifts weight toward the higher tiers. */
export function rollRarity(rnd, luck = 0, min = 0) {
  const pool = RARITIES.slice(min);
  return weightedPick(rnd, pool, (r) => {
    const tier = RARITIES.indexOf(r);
    return r.w * Math.pow(1 + luck * 1.6, tier);
  });
}

export function baseStats() {
  return {
    maxHp: 100,
    regen: 0.3, // HP per second
    shield: 0,
    armor: 0, // internal; damage taken is multiplied by 1 - armor/(0.75+armor)
    evasion: 0, // internal; dodge chance is evasion/(1+evasion)
    lifesteal: 0, // chance per hit to heal 1 HP
    thorns: 0,
    gore: 0, // what the hero's charge does to whatever is in front of him above 14 m/s, grown with his level (gore.js). Snik & Tusk's is 20.
    stomp: 0, // what landing on an enemy does to it, grown with the hero's level (stomp.js). Coil's is 16; a hero with none has no stilts, and does not stomp.
    puppet: 0, // the share of the hero's max HP her dummy has (natter.js). Hush's Natter has 0.35; a hero with none dashes when Dash is pressed.
    thread: 0, // what a loop of the hero's thread does to each enemy in it, grown with the hero's level (thread.js). Bobbin's is 18; a hero with none pays out no thread.
    crowd: 0, // +damage for every enemy within CROWD.R metres, up to CROWD.MAX of them (Tome of Throngs, and Bobbin's own)
    beat: 0, // what a note struck on the beat does to everything close, grown with the hero's level (beat.js). Ruckus's is 12; a hero with none hears no beat and has no Groove.
    groove: 0, // +attack speed for every stack of Groove (beat.js). Ruckus's is 0.04.
    swing: 0, // +damage for every stack of Groove, for the Ruckus who hits harder and not faster
    echo: 0, // the chance that a blow lands again a beat later, for BEAT.ECHO of it; past 100%, twice (Tome of Echoes)
    airDamage: 0, // +damage while off the ground (Coil gains it every level)
    groundSpeed: 1, // how fast the hero runs on the ground, as a share of everyone's run (Coil's is 0.9)
    damage: 1,
    crit: 0.05,
    critDmg: 2,
    attackSpeed: 1,
    count: 0,
    size: 1,
    projSpeed: 1,
    duration: 1,
    knockback: 1,
    moveSpeed: 1,
    luck: 0,
    curse: 0,
    pickup: 1,
    xp: 1,
    gold: 1,
    jump: 1,
    airJumps: 1,
    airDashes: 1,
    staminaMax: 3,
    staminaRegen: 1,
    slideFriction: 1,
    freeSlide: 0, // m/s: a slide faster than this loses no speed at all (0: none). Kai's is 17.5.
    dragStart: MOVE.DRAG_START, // m/s: where the soft speed cap starts to hold the hero back. Kai's is 17.6.
    uphill: 1, // how much of a hill's pull back a slide up it feels. Kai's is 0.5: hills are waves to him.
    airAccel: 1,
    momentum: 0, // +damage per m/s above 8
    overclock: 0, // +attack speed per m/s above 8
    abilityCd: 1, // multiplier on the hero ability's cooldown
    maxHpPct: 0, // max HP is raised by this fraction of itself, after everything else (golden statues)
  };
}

const pct = (v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`;
const flat = (v) => `${v >= 0 ? '+' : ''}${Math.round(v * 10) / 10}`;

// Tomes: one stat each. `per` is the common-rarity value of one level; rarity multiplies it.
// There is no tome of projectiles: +1 projectile is the legendary card below.
export const TOMES = [
  { id: 'might', name: 'Tome of Might', icon: '✊', stat: 'damage', per: 0.08, fmt: pct, label: 'Damage' },
  { id: 'haste', name: 'Tome of Haste', icon: '⏱', stat: 'attackSpeed', per: 0.075, fmt: pct, label: 'Attack speed' },
  { id: 'reach', name: 'Tome of Reach', icon: '◎', stat: 'size', per: 0.1, fmt: pct, label: 'Size' },
  { id: 'focus', name: 'Tome of Focus', icon: '✧', stat: 'crit', per: 0.07, fmt: pct, label: 'Crit chance' },
  { id: 'vitality', name: 'Tome of Vitality', icon: '♥', stat: 'maxHp', per: 25, fmt: flat, label: 'Max HP' },
  { id: 'mending', name: 'Tome of Mending', icon: '✚', stat: 'regen', per: 0.5, fmt: flat, label: 'HP per second' },
  { id: 'ward', name: 'Tome of Wards', icon: '⛨', stat: 'shield', per: 20, fmt: flat, label: 'Shield' },
  { id: 'plating', name: 'Tome of Plating', icon: '▣', stat: 'armor', per: 0.12, fmt: pct, label: 'Armour' },
  { id: 'swift', name: 'Tome of Swiftness', icon: '➤', stat: 'moveSpeed', per: 0.07, fmt: pct, label: 'Move speed' },
  { id: 'fortune', name: 'Tome of Fortune', icon: '☘', stat: 'luck', per: 0.07, fmt: pct, label: 'Luck' },
  { id: 'insight', name: 'Tome of Insight', icon: '✎', stat: 'xp', per: 0.09, fmt: pct, label: 'XP gain' },
  { id: 'pull', name: 'Tome of Pull', icon: '⊛', stat: 'pickup', per: 0.4, fmt: pct, label: 'Pickup range' },
  { id: 'force', name: 'Tome of Force', icon: '➹', stat: 'knockback', per: 0.2, fmt: pct, label: 'Knockback' },
  { id: 'leech', name: 'Tome of Leeching', icon: '♆', stat: 'lifesteal', per: 0.05, fmt: pct, label: 'Lifesteal chance' },
  { id: 'momentum', name: 'Tome of Momentum', icon: '≫', stat: 'momentum', per: 0.012, fmt: (v) => `+${(v * 100).toFixed(1)}%`, label: 'Damage per m/s over 8' },
  { id: 'vigor', name: 'Tome of Vigor', icon: '⚡', stat: 'staminaRegen', per: 0.15, fmt: pct, label: 'Stamina regen' },
  { id: 'curse', name: 'Tome of Curses', icon: '☠', stat: 'curse', per: 0.1, fmt: pct, label: 'Enemy count and health (more XP)', weight: 0.5 },
  { id: 'greed', name: 'Tome of Greed', icon: '◈', stat: 'gold', per: 0.12, fmt: pct, label: 'Gold gain', weight: 0.7 },
  { id: 'linger', name: 'Tome of Lingering', icon: '∞', stat: 'duration', per: 0.15, fmt: pct, label: 'Duration', weight: 0.7 },
  { id: 'shadow', name: 'Tome of Shadows', icon: '☽', stat: 'evasion', per: 0.08, fmt: pct, label: 'Evasion', weight: 0.8 },
  { id: 'barbs', name: 'Tome of Barbs', icon: '✶', stat: 'thorns', per: 8, fmt: flat, label: 'Thorns (damage to whatever hits you, grows with your level)', weight: 0.7 },
  { id: 'throng', name: 'Tome of Throngs', icon: '⁂', stat: 'crowd', per: 0.008, fmt: (v) => `+${(v * 100).toFixed(1)}%`, label: `Damage for each enemy within ${CROWD.R} m (up to ${CROWD.MAX})`, weight: 0.8 },
  { id: 'echo', name: 'Tome of Echoes', icon: '♪', stat: 'echo', per: 0.1, fmt: pct, label: `Chance a hit lands again a beat later, for ${Math.round(BEAT.ECHO * 100)}% (past 100%, twice)`, weight: 0.8 },
];
export const TOME_BY_ID = Object.fromEntries(TOMES.map((t) => [t.id, t]));

// +1 projectile on every weapon, as a level-up card of its own. It is no tome and takes no slot. A
// level-up deals it only when a rarity roll comes up Legendary (luck helps); once dealt, `w` is its
// weight against the other cards, the same as another level of a tome the run holds.
export const PROJECTILE_CARD = { stat: 'count', v: 1, title: '+1 Projectile', icon: 'volley', glyph: '⁂', w: 2.6 };

// Charge-shrine boons: smaller than a tome level, but they do not take a slot.
export const BOONS = [
  { stat: 'damage', v: 0.12, fmt: pct, label: 'Damage' },
  { stat: 'attackSpeed', v: 0.06, fmt: pct, label: 'Attack speed' },
  { stat: 'count', v: 1, fmt: flat, label: 'Projectile', weight: 0.25 },
  { stat: 'size', v: 0.08, fmt: pct, label: 'Size' },
  { stat: 'crit', v: 0.05, fmt: pct, label: 'Crit chance' },
  { stat: 'maxHp', v: 15, fmt: flat, label: 'Max HP' },
  { stat: 'regen', v: 0.3, fmt: flat, label: 'HP per second' },
  { stat: 'shield', v: 10, fmt: flat, label: 'Shield' },
  { stat: 'armor', v: 0.05, fmt: pct, label: 'Armour' },
  { stat: 'moveSpeed', v: 0.05, fmt: pct, label: 'Move speed' },
  { stat: 'luck', v: 0.05, fmt: pct, label: 'Luck' },
  { stat: 'xp', v: 0.075, fmt: pct, label: 'XP gain' },
  { stat: 'pickup', v: 0.2, fmt: pct, label: 'Pickup range' },
  { stat: 'staminaRegen', v: 0.1, fmt: pct, label: 'Stamina regen' },
  { stat: 'jump', v: 0.05, fmt: pct, label: 'Jump height' },
];

// Golden statues are scattered over every map. Running into one shatters it for one of these,
// for the rest of the run. Every one is worth 1%; `run.statues` counts how many of each were
// found. The first four come up twice as often as the rest. `icon` is the tome or item that
// does the same job.
export const STATUE_BUFFS = [
  { id: 'damage', stat: 'damage', v: 0.01, label: 'damage', icon: 'might', weight: 2 },
  { id: 'attackSpeed', stat: 'attackSpeed', v: 0.01, label: 'attack speed', icon: 'haste', weight: 2 },
  { id: 'moveSpeed', stat: 'moveSpeed', v: 0.01, label: 'move speed', icon: 'swift', weight: 2 },
  { id: 'health', stat: 'maxHpPct', v: 0.01, label: 'max HP', icon: 'vitality', weight: 2 },
  { id: 'crit', stat: 'crit', v: 0.01, label: 'crit chance', icon: 'focus', weight: 1 },
  { id: 'ability', stat: 'abilityCd', v: -0.01, label: 'ability recharge', icon: 'battery', weight: 1 },
  { id: 'size', stat: 'size', v: 0.01, label: 'size', icon: 'reach', weight: 1 },
  { id: 'xp', stat: 'xp', v: 0.01, label: 'XP gain', icon: 'insight', weight: 1 },
];
export const STATUE_BY_ID = Object.fromEntries(STATUE_BUFFS.map((b) => [b.id, b]));
const STATUE_WEIGHT = STATUE_BUFFS.reduce((n, b) => n + b.weight, 0);

/** The buff a statue holds, from a number in [0, 1) that the map rolled for it (anything else is clamped into range). */
export function statueBuff(roll) {
  let r = (roll > 0 ? Math.min(roll, 0.999999) : 0) * STATUE_WEIGHT;
  for (const b of STATUE_BUFFS) if ((r -= b.weight) < 0) return b;
  return STATUE_BUFFS[STATUE_BUFFS.length - 1];
}

// Items come from chests, idols and the peddler. No slot limit. `on` hooks are wired up in game.js.
export const ITEMS = [
  { id: 'heart', name: 'Iron Heart', icon: '♥', rarity: 0, desc: '+40 max HP', stats: { maxHp: 40 } },
  { id: 'whet', name: 'Whetstone', icon: '◆', rarity: 0, desc: '+12% damage', stats: { damage: 0.12 } },
  { id: 'glass', name: 'Hourglass', icon: '⧗', rarity: 0, desc: '+10% attack speed', stats: { attackSpeed: 0.1 } },
  { id: 'lens', name: 'Cracked Lens', icon: '◉', rarity: 0, desc: '+10% crit chance', stats: { crit: 0.1 } },
  { id: 'clover', name: 'Pressed Clover', icon: '☘', rarity: 0, desc: '+15% luck', stats: { luck: 0.15 } },
  { id: 'coin', name: 'Bent Coin', icon: '◈', rarity: 0, desc: '+25% gold', stats: { gold: 0.25 } },
  { id: 'page', name: 'Dog-eared Page', icon: '✎', rarity: 0, desc: '+15% XP', stats: { xp: 0.15 } },
  { id: 'cell', name: 'Kinetic Cell', icon: '⚡', rarity: 0, desc: '+25% stamina regen', stats: { staminaRegen: 0.25 } },
  { id: 'wax', name: 'Slick Wax', icon: '≈', rarity: 0, desc: 'Slides lose 35% less speed', stats: { slideFriction: -0.35 } },
  { id: 'feather', name: 'Tailfeather', icon: '❧', rarity: 0, desc: '+30% air acceleration (stronger air strafing)', stats: { airAccel: 0.3 } },
  { id: 'lode', name: 'Lodestone', icon: '⊛', rarity: 0, desc: '+40% pickup range', stats: { pickup: 0.4 } },
  { id: 'shell', name: 'Snail Shell', icon: '▣', rarity: 1, desc: '+15% armour', stats: { armor: 0.15 } },
  { id: 'fang', name: 'Thirsty Fang', icon: '♆', rarity: 1, desc: '+5% lifesteal chance', stats: { lifesteal: 0.05 } },
  { id: 'spring', name: 'Spring Heels', icon: '⇪', rarity: 1, desc: '+1 air jump', stats: { airJumps: 1 } },
  { id: 'boom', name: 'Sonic Boom', icon: '≋', rarity: 1, desc: 'Dashing through enemies damages and shoves them', hook: 'dashDamage' },
  { id: 'meteor', name: 'Meteor Boots', icon: '☄', rarity: 1, desc: 'Hard landings and down dashes make a shockwave', hook: 'landShock' },
  { id: 'kick', name: 'Wallkicker', icon: '⟂', rarity: 1, desc: 'Wall jumps release a nova', hook: 'wallNova' },
  { id: 'wake', name: 'Slipstream', icon: '〰', rarity: 1, desc: 'Sliding cuts enemies you pass', hook: 'slideWake' },
  { id: 'mirror', name: 'Smoke Mirror', icon: '☽', rarity: 1, desc: '+12% evasion', stats: { evasion: 0.12 } },
  { id: 'bramble', name: 'Bramble Coat', icon: '✶', rarity: 1, desc: '+15 thorns, +5% armour', stats: { thorns: 15, armor: 0.05 } },
  { id: 'belt', name: "Giant's Belt", icon: '◎', rarity: 2, desc: '+25% size', stats: { size: 0.25 } },
  { id: 'lung', name: 'Second Wind', icon: '❖', rarity: 2, desc: '+1 stamina bar', stats: { staminaMax: 1 } },
  { id: 'jet', name: 'Afterjet', icon: '➠', rarity: 2, desc: '+1 air dash (and down dash)', stats: { airDashes: 1 } },
  { id: 'foot', name: "Hare's Foot", icon: '❦', rarity: 2, desc: 'Each chained bunny hop: +4% damage (max 10 stacks)', hook: 'hopStacks' },
  { id: 'cloak', name: 'Phase Cloak', icon: '☾', rarity: 2, desc: 'Untouchable for 0.4 s when a dash starts', hook: 'dashPhase' },
  { id: 'die', name: 'Loaded Die', icon: '⚅', rarity: 2, desc: '+50% crit damage', stats: { critDmg: 0.5 } },
  { id: 'battery', name: 'Capacitor', icon: '▮', rarity: 2, desc: 'Hero ability recharges 20% faster', stats: { abilityCd: -0.2 } },
  { id: 'clock', name: 'Overclock', icon: '✺', rarity: 3, desc: '+1% attack speed per m/s over 8', stats: { overclock: 0.01 } },
  { id: 'charm', name: 'Guardian Charm', icon: '✙', rarity: 3, desc: 'Survive one killing blow per stage', hook: 'revive' },
  { id: 'kite', name: 'Kite Tail', icon: '◇', rarity: 3, desc: '+20% damage while you are off the ground', hook: 'airDamage' },
  { id: 'twin', name: 'Twin Barrel', icon: '⁑', rarity: 4, desc: '+1 projectile on every weapon', stats: { count: 1 } },
];
export const ITEM_BY_ID = Object.fromEntries(ITEMS.map((t) => [t.id, t]));

export function rollItem(rnd, luck = 0, minRarity = 0) {
  const rar = rollRarity(rnd, luck, minRarity);
  let tier = RARITIES.indexOf(rar);
  let pool = ITEMS.filter((i) => i.rarity === tier);
  while (!pool.length && tier > 0) pool = ITEMS.filter((i) => i.rarity === --tier);
  return rnd.pick(pool);
}

// Playable characters. `look` feeds the procedural model in playermodel.js: palette, headgear, kit.
export const CHARACTERS = [
  {
    id: 'zip',
    name: 'Zip',
    title: 'Courier',
    weapon: 'afterburn',
    ability: 'overdrive',
    blurb: 'Lives on speed. Four stamina bars, +0.8% damage per m/s over 8.',
    base: { maxHp: 85, staminaMax: 4, momentum: 0.008 },
    perLevel: { moveSpeed: 0.004 },
    look: { body: 0xe8663c, trim: 0x2b2f3a, skin: 0xc98d62, head: 'cap', legs: 0x56627e, boots: 0xf2efe6, accent: 0x3fd2c8, hair: 0x4a342a },
  },
  // `look.body` is Shank's jacket, Jinwoo's coat and Megumi's uniform. `shirt` is what is worn under
  // an open jacket, `slung` keeps the left hand up on a jacket carried over that shoulder, and
  // `card` is the colour of the hero's card in the menus where the body colour would not read.
  // `holds` names weapons the model already has in its hands (or that have nothing to wear: Jinwoo's
  // shadow soldiers rise out of the ground), so they are not worn on the figure as well (gear.js).
  // `intro` is the flourish the hero plays when picked on the title screen (playermodel.js: INTROS).
  {
    id: 'shank',
    name: 'Shank',
    title: 'Greaser',
    weapon: 'shotgun',
    ability: 'stickem',
    blurb: 'Does his best work at arm’s length. Sturdy, and hits 0.8% harder every level.',
    base: { maxHp: 120 },
    perLevel: { damage: 0.008 },
    look: { body: 0x6b4428, trim: 0x1c1c22, skin: 0xe0a882, head: 'pomp', legs: 0xc8322e, boots: 0x1c1c22, accent: 0xe9dcc0, hair: 0x16161c, metal: 0x8e99ad, shirt: 0xf2efe6, card: 0xc8322e, slung: true, holds: ['shotgun', 'slug'], intro: 'comb' },
  },
  {
    id: 'jinwoo',
    name: 'Jinwoo',
    title: 'Nightblade',
    weapon: 'daggers',
    ability: 'arise',
    blurb: 'Fast, sharp and thin-skinned. Starts with 10% crit chance; +2% crit damage every level.',
    base: { maxHp: 85, crit: 0.1 },
    perLevel: { critDmg: 0.02 },
    look: { body: 0x24222f, trim: 0x4a4266, skin: 0xe6cdb8, head: 'fringe', legs: 0x17161d, boots: 0x0f0f14, accent: 0x9a5cff, hair: 0x0d0d12, metal: 0xc9cfe0, card: 0x3b2c78, wisp: 0x6a3fd0, holds: ['daggers', 'soldiers'] },
  },
  // `sign` keeps both hands locked together in front of the chest (playermodel.js: SIGN), with
  // shadow dripping from them in the `wisp` colour; `slouch` tips the chest forward (radians).
  {
    id: 'megumi',
    name: 'Megumi',
    title: 'Shadow Tamer',
    weapon: 'dogs',
    ability: 'tenshadows',
    blurb: 'Lets his shadows do the fighting. Ability recharge starts 10% faster; 0.8% faster every level.',
    base: { maxHp: 95, abilityCd: 0.9 },
    perLevel: { abilityCd: -0.008 },
    look: { body: 0x1d2130, trim: 0xc9a54e, skin: 0xead3c2, head: 'spiky', legs: 0x191c27, boots: 0x111318, accent: 0x7f9cff, hair: 0x0e1016, card: 0x2b3f7a, wisp: 0x3550c0, sign: true, slouch: 0.26, holds: ['dogs', 'mire'] },
  },
  // Scrawl is a sketch come off the page: `body` is the paper of the chest and `skin` of the head
  // and hands, `trim` the ballpoint ink of the stick-thin arms and of every line drawn on him,
  // `rule` the pale blue rule lines of the sheet and `accent` its red margin. `crayon` is the
  // colour of the wax crayon in his fist.
  {
    id: 'scrawl',
    name: 'Scrawl',
    title: 'Living Doodle',
    weapon: 'crayon',
    ability: 'scuffle',
    blurb: 'Scribbled in a hurry and never finished. Learns 15% faster; 1% luckier every level.',
    base: { maxHp: 90, xp: 1.15 },
    perLevel: { luck: 0.01 },
    look: { body: 0xf3eddb, trim: 0x2a46a8, skin: 0xf7f2e4, head: 'scribble', legs: 0x2a46a8, boots: 0xf7f2e4, accent: 0xd8453a, hair: 0x1d2d78, rule: 0x8fb0e6, crayon: 0xf08a24, card: 0x2a46a8, holds: ['crayon', 'circle'] },
  },
  // Kai is a surfer: `body` is his open jacket and `shirt` what shows under it (his bare chest),
  // `legs` his board shorts with an `accent` stripe, and he goes barefoot (`boots` is his skin).
  // `board` is the colour of the crystal surfboard he carries under his right arm and rides on
  // his ice (playermodel.js: CARRY and RIDE). Past his `freeSlide` speed his slides lose nothing,
  // he is up on the board whatever he is doing, and a slide on Cold Snap's ice keeps freezing it
  // under him, with a frozen wave at the nose of the board, until he drops below it. His soft
  // speed cap starts just over that (`dragStart`), so on the flat a slide that fast never slows
  // below it. A slide up a hill loses him half what it loses anyone else (`uphill`), and down one
  // he gains it all, so he rides hills like waves.
  {
    id: 'kai',
    name: 'Kai Frost',
    title: 'Wave Rider',
    weapon: 'riptide',
    ability: 'coldsnap',
    blurb: 'Goes with the flow. Hits push 20% harder; slides slow 1% less a level, and not at all above 17.5 m/s.',
    base: { maxHp: 100, knockback: 1.2, freeSlide: 17.5, dragStart: 17.6, uphill: 0.5 },
    perLevel: { slideFriction: -0.01 },
    look: { body: 0x7fd3f2, trim: 0xe9fbff, skin: 0xd9a77e, head: 'shaggy', legs: 0x1f4f8f, boots: 0xd9a77e, accent: 0xff8a3c, hair: 0xeef6fb, shirt: 0xd9a77e, board: 0xa9ecff, card: 0x2f8fc4, carry: true },
  },
  // Snik & Tusk are two: a goblin and the boar he rides (`mount`; playermodel.js and tusk.js).
  // `skin` is Snik's green hide, `body` the leather of his patchwork hood and jerkin with `accent`
  // and `leather` for its patches, `trim` the bone of his blowpipe, and `legs` and `boots` his
  // trousers and foot wraps. `hog` is Tusk's hide, `bristle` and `bristleTip` his mohawk, `tusk`
  // his tusks, `snout` and `hoof` the rest of him, and `saddle` the leather he wears; `venom` is
  // the green of the poison. The game moves the boar: Snik only sits on him, and spits. Faster than
  // 14 m/s Tusk gores whatever is in front of him (`gore`, gore.js), and his tusks glow with it.
  // In their other loadout it is the other way round (`hoist`, LOADOUTS below): Snik walks, holding
  // Tusk up over his head, and Tusk shoots a crossbow from each forehoof.
  {
    id: 'snik',
    name: 'Snik & Tusk',
    title: 'Boar Raider',
    weapon: 'blowpipe',
    ability: 'hoglaunch',
    blurb: 'A goblin with a grudge on a boar with a temper. Sturdy and prickly; above 14 m/s Tusk gores whatever is in front of him, and poison lasts 1% longer every level.',
    base: { maxHp: 120, thorns: 8, gore: 20 },
    perLevel: { duration: 0.01 },
    look: {
      head: 'goblin',
      mount: true,
      skin: 0x8fae4a,
      body: 0x8a5a34,
      trim: 0xe9dcbc,
      legs: 0x4f4638,
      boots: 0x9a7a52,
      accent: 0xb0442e,
      leather: 0x5b3a22,
      hair: 0x2a1f18,
      hog: 0x6e4a3a,
      bristle: 0x241914,
      bristleTip: 0x9a6a44,
      tusk: 0xf2e8cc,
      snout: 0x9a6660,
      hoof: 0x231a16,
      saddle: 0x6a4028,
      venom: 0x8fe04a,
      card: 0x5a7a2a,
      holds: ['blowpipe', 'puffball'],
    },
  },
  // Aaron is a soldier in a cropped military jacket (`body`) over a white shirt (`shirt`), white
  // trousers (`legs`), a brown `sash` round his waist and tall leather `boots`, with the crossed
  // swords on a shield sewn on his jacket (`badge` its colour, `steel` the swords'). `iris` is the
  // green of his eyes. The gear on his hips (`metal`) shoots his anchor line and vents its steam
  // (abilities.js: anchor), and he holds a long blade in each hand. `tall` scales the whole figure.
  {
    id: 'aaron',
    name: 'Aaron Hunter',
    title: 'Anchor Scout',
    weapon: 'blades',
    ability: 'anchor',
    blurb: 'Never on the ground for long. Steers 20% better in the air, and every level the speed he carries adds a little more to his damage.',
    base: { maxHp: 100, airAccel: 1.2 },
    perLevel: { momentum: 0.0004 },
    look: {
      head: 'tousled',
      body: 0xb48a5c,
      trim: 0x5a3a24,
      skin: 0xefc3a0,
      legs: 0xeeece4,
      boots: 0x4a2f1e,
      accent: 0x2fc4a8,
      hair: 0x3b2518,
      shirt: 0xf4f1ea,
      sash: 0x7a4628,
      metal: 0x9aa6b4,
      badge: 0xf1e6c8,
      steel: 0x8e9aab,
      iris: 0x22b89c,
      card: 0x8a6440,
      tall: 1.05,
      holds: ['blades', 'lances'],
    },
  },
  // Coil is a circus acrobat on curved leaf-spring jumping stilts (`stilts`: playermodel.js builds
  // them, player.js and stomp.js move her on them). `body` is her leotard, striped across in
  // `accent`, `legs` her tights and `boots` her boots; `trim` is the juggler's belt with three
  // clubs hanging from it (`club`, with `clubTip` at the ends), `metal` the stilts' frames,
  // `spring` their leaf springs and `pad` the rubber feet under them. `plume` is the feather
  // standing up out of her topknot. `tall` stretches her as it does Aaron, and `lift` stands her
  // up on the stilts, the way it stands Zip up on skates.
  {
    id: 'coil',
    name: 'Coil',
    title: 'Stilt Acrobat',
    weapon: 'clubs',
    ability: 'trampoline',
    blurb: 'The horde is her floor. Stomps off enemies; the ground is the slow part. 10% slower on it, and +0.5% damage off it every level.',
    base: { maxHp: 90, stomp: 16, groundSpeed: 0.9 },
    perLevel: { airDamage: 0.005 },
    look: {
      head: 'plume',
      body: 0xd8344a,
      accent: 0xf6ead2,
      trim: 0x2a2c48,
      skin: 0xe6b48e,
      legs: 0x2a2c48,
      boots: 0xf6ead2,
      hair: 0x2a1812,
      metal: 0xc9d2dc,
      spring: 0xffc83a,
      pad: 0x26262e,
      club: 0xf6ead2,
      clubTip: 0xd8344a,
      plume: 0xffc83a,
      card: 0xd8344a,
      stilts: true,
      lift: 0.42,
      tall: 1.06,
      holds: ['clubs'],
    },
  },
  // Hush is a ventriloquist in a velvet tailcoat (`body`, with facings and lining in `trim`) whose
  // collar stands up over her mouth, so her lips are never seen to move; `linen` is her shirt
  // front and gloves, `accent` the gold of her buttons. Natter, her dummy, sits on her left arm
  // (`natter`: playermodel.js builds him, natter.js throws him): `wood` is his carved face and
  // hands, `suit` his little jacket, `bow` his bow tie, `paint` his painted-on hair and `monocle`
  // the gold of his eyeglass; `iris` is the colour of her eyes. Dash throws him and Dash again
  // swaps her to him (natter.js).
  {
    id: 'hush',
    name: 'Hush',
    title: 'Ventriloquist',
    weapon: 'wisecrack',
    ability: 'punchline',
    blurb: 'Throws her voice. Dash throws Natter, not her, and Dash again puts her where he is. +1% evasion every level.',
    base: { maxHp: 85, puppet: 0.35 },
    perLevel: { evasion: 0.01 },
    look: {
      head: 'bob',
      body: 0x5a1f4a,
      trim: 0x2a0e24,
      skin: 0xe8c4b0,
      legs: 0x1c1a24,
      boots: 0x14121a,
      accent: 0xd9b25a,
      hair: 0x16121c,
      linen: 0xf4efe6,
      wood: 0xd9a878,
      suit: 0x2f6a4a,
      paint: 0x3a2214,
      monocle: 0xf2c84a,
      bow: 0xc8293f,
      iris: 0x7a4aa8,
      card: 0x7a2a64,
      natter: true,
    },
  },
  // Bobbin is a rag doll: `skin` is her linen, `hair` her yarn braids (they hang from the tail:
  // playermodel.js), `body` her pinafore with `patch` and `patch2` sewn on it, `stripe` the
  // stripes of her stockings and `button` her one button eye. She carries a needle as long as her
  // leg in her right hand, a pincushion on her left wrist and a great spool (`wood`) of `yarn` on
  // her back, and the thread pays out from it behind her wherever she goes (thread.js).
  {
    id: 'bobbin',
    name: 'Bobbin',
    title: 'Rag Doll',
    weapon: 'needle',
    ability: 'drawstring',
    blurb: 'Runs rings round the horde. Cross her own thread and the loop pulls tight on everything in it. Hits harder for each enemy close by, and more so every level.',
    base: { maxHp: 95, thread: 18, crowd: 0.004 },
    perLevel: { crowd: 0.0002 },
    look: {
      head: 'yarn',
      body: 0x2f7f86,
      trim: 0xf4ead6,
      skin: 0xecd3ae,
      legs: 0xf4ead6,
      boots: 0x3a2430,
      accent: 0xf2b632,
      hair: 0xd9403a,
      metal: 0xd3dbe4,
      patch: 0xf2b632,
      patch2: 0xe58aa0,
      stripe: 0xd9403a,
      button: 0x1c2030,
      yarn: 0xe8293f,
      wood: 0xb98550,
      card: 0x2f7f86,
      tall: 0.95,
      holds: ['needle', 'pins'],
    },
  },
  // Ruckus is a one-man band: a straw boater (`straw`, its `band` round the crown), a moustache, a
  // harmonica on a wire in front of his mouth, a striped shirt (`trim`, its stripes `stripe`) under
  // a waistcoat (`body`), a bow tie, checked trousers and spats. On his back is a bass drum
  // (`shell`, its skin `drumhead`) with a beater that strikes it on the beat and a pair of cymbals
  // on top that clap between beats (`brass`), a horn over his left shoulder, a mallet in his fist
  // and a tin cup for the takings swinging from the drum on a cord (the tail). The camera is behind
  // him, so the drum is what the player watches to keep time (beat.js; playermodel.js: bandPose).
  {
    id: 'ruckus',
    name: 'Ruckus',
    title: 'One-Man Band',
    weapon: 'earworm',
    ability: 'drumsolo',
    blurb: 'Plays to the beat, and a hop is two beats long. A jump or a dash on the beat rings out a note and builds Groove: +4% attack speed a stack, up to 8, and 0.1% more a stack every level.',
    base: { maxHp: 100, beat: 12, groove: 0.04 },
    perLevel: { groove: 0.001 },
    look: {
      head: 'boater',
      body: 0x8e2f3f,
      trim: 0xf4ecd8,
      skin: 0xe0a67c,
      legs: 0x3f5c56,
      boots: 0x2a1f1c,
      accent: 0xf2b632,
      hair: 0x5a3320,
      metal: 0xc9d1da,
      stripe: 0x2f6f8a,
      straw: 0xe8cf86,
      band: 0xc8323a,
      shell: 0xc8323a,
      drumhead: 0xf6efdc,
      brass: 0xe2b23e,
      check: 0x54786f,
      card: 0x8e2f3f,
      holds: ['earworm', 'cymbals'],
    },
  },
  // The hero below starts locked. `unlock.cost` is in shards; `unlock.feat` is a deed that opens
  // it for free (`test` reads the saved records).
  {
    id: 'dusty',
    name: 'Dusty',
    title: 'Drifter',
    weapon: 'sixgun',
    ability: 'fanfire',
    blurb: 'Quick hands. +1.2% attack speed every level, and gold comes easier.',
    base: { maxHp: 100, gold: 1.25 },
    perLevel: { attackSpeed: 0.012 },
    look: { body: 0x9a6b3c, trim: 0x3a2a1e, skin: 0xd9a27a, head: 'brim', legs: 0x4a5570, boots: 0x3a2a1e, accent: 0xc8323a, hair: 0x2a1c14 },
    unlock: { cost: 120, feat: 'Beat a stage boss', test: (r) => r.bosses >= 1 },
  },
];
export const CHARACTER_BY_ID = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));

// Loadouts: another way to play a hero, picked on the title screen beside the skins (the hero's own
// way is its "Classic" loadout, id ''). A loadout starts the hero with a weapon of its own, and its
// stats lean another way. The ability and the figure stay the hero's unless the loadout says otherwise.
//   id        kept in the save and sent to a co-op partner or rival, so never change one
//   title     in place of the hero's title on its card and nameplate
//   weapon    the weapon it starts with (weapons.js). A loadout's weapon is the hero's alone: it is
//             never dealt at a level-up, and it evolves with the same tome as the hero's own weapon.
//   blurb     in place of the hero's blurb: what the stats below do
//   base, perLevel   laid over the hero's own, stat by stat. A stat put back to its base value (or
//             to 0 in perLevel) takes away what the hero has there.
//   ability   (optional) in place of the hero's own (abilities.js)
//   look      (optional) laid over the hero's look, key by key, and under a skin's: the same hero
//             built another way (Snik carrying Tusk instead of riding him, Jinwoo with no daggers
//             in his hands and his arms folded)
// A weapon the figure already holds in its hands (Shank's shotgun fires the slugs) is listed in the
// hero's `look.holds` (or the loadout's), so it is not worn as well.
export const LOADOUTS = {
  zip: [
    {
      id: 'wired',
      title: 'Spark Runner',
      weapon: 'livewire',
      blurb: 'Lives on speed, and runs hot. Four stamina bars, +0.8% attack speed per m/s over 8.',
      base: { momentum: 0, overclock: 0.008 },
    },
  ],
  shank: [
    {
      id: 'slugger',
      title: 'Slugger',
      weapon: 'slug',
      blurb: 'Steps back and lines them up. Less sturdy, but starts with 10% crit chance, and hits 0.8% harder every level.',
      base: { maxHp: 105, crit: 0.1 },
    },
  ],
  jinwoo: [
    {
      id: 'hunter',
      title: 'Shadow Hunter',
      weapon: 'soldiers',
      blurb: 'Strikes from the edge of the fight. Starts with 15% crit chance; +0.4% crit chance every level.',
      base: { crit: 0.15 },
      perLevel: { critDmg: 0, crit: 0.004 },
      // his soldiers do the fighting, so his hands are empty and his arms folded (playermodel.js:
      // FOLD). Daggers picked up in a run are worn in his boots, as on anyone else.
      look: { fold: true, holds: ['soldiers'] },
    },
  ],
  megumi: [
    {
      id: 'binder',
      title: 'Shadow Binder',
      weapon: 'mire',
      blurb: 'Lets his shadow spread. Everything he casts is 10% bigger, and 0.8% bigger again every level.',
      base: { abilityCd: 1, size: 1.1 },
      perLevel: { abilityCd: 0, size: 0.008 },
    },
  ],
  scrawl: [
    {
      id: 'marker',
      title: 'Magic Marker',
      weapon: 'circle',
      blurb: 'Scribbled in a hurry and never finished. Starts 15% luckier; learns 1% faster every level.',
      base: { xp: 1, luck: 0.15 },
      perLevel: { luck: 0, xp: 0.01 },
    },
  ],
  kai: [
    {
      id: 'undertow',
      title: 'Tide Caller',
      weapon: 'whirlpool',
      blurb: 'Goes with the flow. His currents run 20% longer; slides slow 1% less a level, and not at all above 17.5 m/s.',
      base: { knockback: 1, duration: 1.2 },
    },
  ],
  snik: [
    {
      id: 'bog',
      title: 'Boar Bearer',
      weapon: 'crossbows',
      ability: 'hogtoss',
      blurb: 'A goblin with a grudge holding up a boar with a temper. Tougher but not prickly, and no charge; Tusk shoots 0.8% faster every level.',
      base: { maxHp: 130, thorns: 0, gore: 0 },
      perLevel: { duration: 0, attackSpeed: 0.008 },
      look: { mount: false, hoist: true, holds: ['crossbows'] },
    },
  ],
  aaron: [
    {
      id: 'siege',
      title: 'Siege Scout',
      weapon: 'lances',
      blurb: 'Never on the ground for long. Steers 20% better in the air, and every level his anchor line recharges 0.6% faster.',
      perLevel: { momentum: 0, abilityCd: -0.006 },
    },
  ],
  coil: [
    {
      id: 'hooper',
      title: 'Hoop Diver',
      weapon: 'hoop',
      blurb: 'The horde is her floor. Stomps off enemies; the ground is the slow part. 10% slower on it, and everything she throws is 1% bigger every level.',
      perLevel: { airDamage: 0, size: 0.01 },
    },
  ],
  hush: [
    {
      id: 'headliner',
      title: 'Headliner',
      weapon: 'spotlight',
      blurb: 'Throws her voice, and Natter takes more of it: half her max HP. Dash throws him, Dash again swaps her to him. Her act runs 1% longer every level.',
      base: { maxHp: 95, puppet: 0.5 },
      perLevel: { evasion: 0, duration: 0.01 },
    },
  ],
  bobbin: [
    {
      id: 'pincushion',
      title: 'Pin Doctor',
      weapon: 'pins',
      blurb: 'Runs rings round the horde, and picks on the big ones. Starts with 10% crit chance instead of hitting harder in a crowd; +1.5% crit damage every level.',
      base: { crowd: 0, crit: 0.1 },
      perLevel: { crowd: 0, critDmg: 0.015 },
    },
  ],
  ruckus: [
    {
      id: 'clash',
      title: 'Percussionist',
      weapon: 'cymbals',
      blurb: 'Plays to the beat, loudly. His Groove hits harder and not faster: +4% damage a stack, up to 8, and 0.1% more a stack every level.',
      base: { groove: 0, swing: 0.04 },
      perLevel: { groove: 0, swing: 0.001 },
    },
  ],
  dusty: [
    {
      id: 'prospector',
      title: 'Prospector',
      weapon: 'dynamite',
      blurb: 'Short fuse. Hits 1% harder every level, and gold comes easier.',
      perLevel: { attackSpeed: 0, damage: 0.01 },
    },
  ],
};

/** Loadout `id` of hero `heroId`, or null (the hero's own way, or one it does not have). */
export const loadoutOf = (heroId, id) => (id && (LOADOUTS[heroId] || []).find((l) => l.id === id)) || null;

/** A saved { heroId: loadoutId } made safe to use: anything a hero does not have is left out. */
export function normalizeLoadouts(saved) {
  const out = {};
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return out;
  for (const hero of Object.keys(LOADOUTS)) {
    const id = Object.prototype.hasOwnProperty.call(saved, hero) ? saved[hero] : null;
    if (loadoutOf(hero, id)) out[hero] = id;
  }
  return out;
}

/** Every weapon a loadout starts with: none of them is dealt at a level-up. */
export const LOADOUT_WEAPONS = new Set(Object.values(LOADOUTS).flatMap((list) => list.map((l) => l.weapon)));

const _dressed = new Map();
/**
 * Hero `ch` played its loadout `id` way: the same hero with the loadout's title, weapon, blurb and
 * stats in place of its own, and its ability and look if it has them. `loadout` names the
 * loadout and `classic` is the hero as written. The hero itself for '' or a loadout it does not
 * have. The same object comes back every time, so it can be compared and kept.
 */
export function heroAs(ch, id) {
  const lo = ch && loadoutOf(ch.id, id);
  if (!lo) return ch;
  const key = `${ch.id}/${lo.id}`;
  let out = _dressed.get(key);
  if (!out) {
    out = Object.freeze({
      ...ch,
      title: lo.title || ch.title,
      weapon: lo.weapon,
      ability: lo.ability || ch.ability,
      blurb: lo.blurb,
      base: { ...ch.base, ...lo.base },
      perLevel: { ...ch.perLevel, ...lo.perLevel },
      look: lo.look ? { ...ch.look, ...lo.look } : ch.look,
      loadout: lo.id,
      classic: ch,
    });
    _dressed.set(key, out);
  }
  return out;
}

/** Recompute every stat from scratch. Cheap enough to run whenever the build changes. */
export function computeStats(run) {
  const s = baseStats();
  const ch = run.character;
  for (const k in ch.base) s[k] = ch.base[k];
  for (const k in ch.perLevel) s[k] += ch.perLevel[k] * (run.level - 1);
  // permanent upgrades bought with shards (meta.js)
  if (run.meta) for (const k in run.meta) s[k] += run.meta[k];
  for (const t of run.tomes) s[t.def.stat] += t.value;
  for (const k in run.boons) s[k] += run.boons[k];
  for (const it of run.items) {
    if (!it.def.stats) continue;
    for (const k in it.def.stats) s[k] += it.def.stats[k] * it.count;
  }
  if (run.statues) for (const id in run.statues) if (STATUE_BY_ID[id]) s[STATUE_BY_ID[id].stat] += STATUE_BY_ID[id].v * run.statues[id];
  s.maxHp *= 1 + s.maxHpPct;
  s.slideFriction = Math.max(0.25, s.slideFriction);
  s.attackSpeed = Math.max(0.2, s.attackSpeed);
  s.abilityCd = Math.max(0.4, s.abilityCd);
  return s;
}

export function xpForLevel(level) {
  return Math.floor(6 + level * 3.2 + level * level * 0.28);
}
