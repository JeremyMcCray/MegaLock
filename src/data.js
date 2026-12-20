// Game data: rarities, characters, tomes (stat books), items, shrine boons, and the stat math.
// All names and characters here are original to this project.

import { weightedPick } from './util.js';
import { MOVE } from './config.js';

export const RARITIES = [
  { id: 'common', name: 'Common', mul: 1.0, color: '#c3cad6', w: 62 },
  { id: 'uncommon', name: 'Uncommon', mul: 1.2, color: '#63d86b', w: 24 },
  { id: 'rare', name: 'Rare', mul: 1.4, color: '#4fb0ff', w: 9.5 },
  { id: 'epic', name: 'Epic', mul: 1.6, color: '#b97aff', w: 3.6 },
  { id: 'legendary', name: 'Legendary', mul: 2.0, color: '#ffb830', w: 0.9 },
];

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
export const TOMES = [
  { id: 'might', name: 'Tome of Might', icon: '✊', stat: 'damage', per: 0.08, fmt: pct, label: 'Damage' },
  { id: 'haste', name: 'Tome of Haste', icon: '⏱', stat: 'attackSpeed', per: 0.075, fmt: pct, label: 'Attack speed' },
  { id: 'volley', name: 'Tome of Volleys', icon: '⁂', stat: 'count', per: 1, fmt: flat, label: 'Projectiles', fixed: true, weight: 0.45, minRarity: 1 },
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
];
export const TOME_BY_ID = Object.fromEntries(TOMES.map((t) => [t.id, t]));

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
    id: 'rook',
    name: 'Rook',
    title: 'Gate Sergeant',
    weapon: 'cleaver',
    ability: 'bulwark',
    blurb: 'Sturdy and simple. Gains 1.5% armour every level.',
    base: { maxHp: 125 },
    perLevel: { armor: 0.015 },
    look: { body: 0x4f6d8f, trim: 0xd9b25a, skin: 0xe7b98f, head: 'helm', legs: 0x4d5c7a, boots: 0x6a5240, accent: 0xc94f3f, metal: 0xaab6c6 },
  },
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
  {
    id: 'volt',
    name: 'Volt',
    title: 'Tinker',
    weapon: 'stormrod',
    ability: 'discharge',
    blurb: 'A walking capacitor. Gains 1% crit chance every level.',
    base: { maxHp: 95 },
    perLevel: { crit: 0.01 },
    look: { body: 0x6c5ce7, trim: 0xf6e05e, skin: 0x9fb6c9, head: 'antenna', legs: 0x4a4580, boots: 0x8e99ad, metal: 0x8e99ad },
  },
  {
    id: 'juno',
    name: 'Juno',
    title: 'Outrider',
    weapon: 'longbow',
    ability: 'updraft',
    blurb: 'Arrows fly where you aim. Starts with an extra air jump.',
    base: { maxHp: 90, airJumps: 2 },
    perLevel: { projSpeed: 0.01, damage: 0.005 },
    look: { body: 0x3f8f5a, trim: 0x8a5a2b, skin: 0xf0c7a0, head: 'hood', legs: 0x6b5a45, boots: 0x4a3524, accent: 0xe8d9a8, hair: 0x9a4a2a },
  },
  {
    id: 'moss',
    name: 'Moss',
    title: 'Hermit',
    weapon: 'halo',
    ability: 'bloom',
    blurb: 'Hard to kill. +2 max HP and +0.04 HP/s every level.',
    base: { maxHp: 115, regen: 0.5 },
    perLevel: { maxHp: 2, regen: 0.04 },
    look: { body: 0x7d8f4a, trim: 0xb9a07a, skin: 0xd9c9a8, head: 'hat', legs: 0x6a6248, boots: 0x8a6a48, hair: 0xe8e4d8 },
  },
  // `look.body` is Shank's jacket, Jinwoo's coat and Megumi's uniform. `shirt` is what is worn under
  // an open jacket, `slung` keeps the left hand up on a jacket carried over that shoulder, and
  // `card` is the colour of the hero's card in the menus where the body colour would not read.
  // `holds` names weapons the model already has in its hands, so they are not worn on the figure as
  // well (gear.js). `intro` is the flourish the hero plays when picked on the title screen
  // (playermodel.js: INTROS).
  {
    id: 'shank',
    name: 'Shank',
    title: 'Greaser',
    weapon: 'shotgun',
    ability: 'stickem',
    blurb: 'Does his best work at arm’s length. Sturdy, and hits 0.8% harder every level.',
    base: { maxHp: 120 },
    perLevel: { damage: 0.008 },
    look: { body: 0x6b4428, trim: 0x1c1c22, skin: 0xe0a882, head: 'pomp', legs: 0xc8322e, boots: 0x1c1c22, accent: 0xe9dcc0, hair: 0x16161c, metal: 0x8e99ad, shirt: 0xf2efe6, card: 0xc8322e, slung: true, holds: ['shotgun'], intro: 'comb' },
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
    look: { body: 0x24222f, trim: 0x4a4266, skin: 0xe6cdb8, head: 'fringe', legs: 0x17161d, boots: 0x0f0f14, accent: 0x9a5cff, hair: 0x0d0d12, metal: 0xc9cfe0, card: 0x3b2c78, wisp: 0x6a3fd0, holds: ['daggers'] },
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
    look: { body: 0x1d2130, trim: 0xc9a54e, skin: 0xead3c2, head: 'spiky', legs: 0x191c27, boots: 0x111318, accent: 0x7f9cff, hair: 0x0e1016, card: 0x2b3f7a, wisp: 0x3550c0, sign: true, slouch: 0.26, holds: ['dogs'] },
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
    look: { body: 0xf3eddb, trim: 0x2a46a8, skin: 0xf7f2e4, head: 'scribble', legs: 0x2a46a8, boots: 0xf7f2e4, accent: 0xd8453a, hair: 0x1d2d78, rule: 0x8fb0e6, crayon: 0xf08a24, card: 0x2a46a8, holds: ['crayon'] },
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
      holds: ['blowpipe'],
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
      holds: ['blades'],
    },
  },
  // The three below start locked. `unlock.cost` is in shards; `unlock.feat` is a deed that opens
  // them for free (`test` reads the saved records).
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
  {
    id: 'kiln',
    name: 'Kiln',
    title: 'Firebrand',
    weapon: 'ember',
    ability: 'eruption',
    blurb: 'Everything burns bigger. +1.2% size every level.',
    base: { maxHp: 105, size: 1.1 },
    perLevel: { size: 0.012 },
    look: { body: 0x8a3a2a, trim: 0xffa23a, skin: 0xb98a6a, head: 'mask', legs: 0x3a3238, boots: 0x2a2428, accent: 0xff7a2a, metal: 0x6a6470 },
    unlock: { cost: 250, feat: 'Reach level 30 in one run', test: (r) => r.bestLevel >= 30 },
  },
];
export const CHARACTER_BY_ID = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));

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
