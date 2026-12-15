// Progress that outlives a run: shards earned when a run ends, the permanent upgrades they buy
// in the Workshop, and which heroes are unlocked. Pure logic (no DOM, no three.js) so it runs in
// node tests. The saved shape is `save.meta`: { shards, earned, up: { id: level }, heroes: [ids] }.

import { CHARACTERS } from './data.js';

const pct = (v) => `+${Math.round(v * 100)}%`;
const flat = (v) => `+${Math.round(v * 100) / 100}`;

// `stat` upgrades add `per` to a stat every level (see computeStats). The others are read by the
// game directly through metaPerks(). `cost` is the first level's price; each level costs 55% more.
export const META_UPGRADES = [
  { id: 'hide', name: 'Thick Hide', icon: 'vitality', stat: 'maxHp', per: 8, max: 5, cost: 20, fmt: flat, label: 'max HP' },
  { id: 'edge', name: 'Honed Edge', icon: 'might', stat: 'damage', per: 0.04, max: 5, cost: 25, fmt: pct, label: 'damage' },
  { id: 'tempo', name: 'Quick Hands', icon: 'haste', stat: 'attackSpeed', per: 0.03, max: 5, cost: 25, fmt: pct, label: 'attack speed' },
  { id: 'stride', name: 'Long Stride', icon: 'swift', stat: 'moveSpeed', per: 0.02, max: 5, cost: 20, fmt: pct, label: 'move speed' },
  { id: 'lungs', name: 'Deep Lungs', icon: 'vigor', stat: 'staminaRegen', per: 0.05, max: 5, cost: 20, fmt: pct, label: 'stamina regen' },
  { id: 'mend', name: 'Field Dressing', icon: 'mending', stat: 'regen', per: 0.15, max: 5, cost: 20, fmt: flat, label: 'HP per second' },
  { id: 'plate', name: 'Riveted Plate', icon: 'plating', stat: 'armor', per: 0.03, max: 5, cost: 25, fmt: pct, label: 'armour' },
  { id: 'scholar', name: 'Scholar', icon: 'insight', stat: 'xp', per: 0.04, max: 5, cost: 25, fmt: pct, label: 'XP gain' },
  { id: 'purse', name: 'Deep Pockets', icon: 'greed', stat: 'gold', per: 0.08, max: 5, cost: 15, fmt: pct, label: 'gold gain' },
  { id: 'reach', name: 'Long Arms', icon: 'pull', stat: 'pickup', per: 0.1, max: 5, cost: 15, fmt: pct, label: 'pickup range' },
  { id: 'luck', name: "Gambler's Eye", icon: 'fortune', stat: 'luck', per: 0.04, max: 5, cost: 30, fmt: pct, label: 'luck' },
  { id: 'reroll', name: 'Second Opinion', icon: 'reroll', perk: 'rerolls', per: 1, max: 3, cost: 40, fmt: flat, label: 'reroll each run' },
  { id: 'banish', name: 'Blacklist', icon: 'banish', perk: 'banishes', per: 1, max: 3, cost: 40, fmt: flat, label: 'banish each run' },
  { id: 'stake', name: 'Seed Money', icon: 'gold', perk: 'gold', per: 20, max: 3, cost: 30, fmt: flat, label: 'gold at the start of a run' },
  { id: 'shards', name: 'Keen Salvage', icon: 'shard', perk: 'shardMul', per: 0.1, max: 5, cost: 50, fmt: pct, label: 'shards from every run' },
  { id: 'phoenix', name: 'Borrowed Time', icon: 'charm', perk: 'revives', per: 1, max: 1, cost: 300, fmt: flat, label: 'revive each run' },
];
export const META_BY_ID = Object.fromEntries(META_UPGRADES.map((u) => [u.id, u]));

/** Price of the next level of an upgrade the player holds `level` levels of. */
export function metaCost(def, level) {
  return Math.round((def.cost * Math.pow(1.55, level)) / 5) * 5;
}

/** Everything spent on an upgrade so far (what a refund gives back). */
export function metaSpent(def, level) {
  let n = 0;
  for (let i = 0; i < level; i++) n += metaCost(def, i);
  return n;
}

export function defaultMeta() {
  return { shards: 0, earned: 0, up: {}, heroes: CHARACTERS.filter((c) => !c.unlock).map((c) => c.id) };
}

/** A saved meta block made safe to use: unknown ids dropped, levels clamped, starting heroes always present. */
export function normalizeMeta(saved) {
  const m = defaultMeta();
  if (!saved || typeof saved !== 'object') return m;
  const num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  m.shards = num(saved.shards);
  m.earned = Math.max(num(saved.earned), m.shards);
  if (saved.up && typeof saved.up === 'object') {
    for (const u of META_UPGRADES) {
      const lv = Math.min(u.max, num(saved.up[u.id]));
      if (lv) m.up[u.id] = lv;
    }
  }
  if (Array.isArray(saved.heroes)) {
    for (const id of saved.heroes) if (CHARACTERS.some((c) => c.id === id) && !m.heroes.includes(id)) m.heroes.push(id);
  }
  return m;
}

/** Stat additions from the bought upgrades, in the shape computeStats reads as `run.meta`. */
export function metaStats(meta) {
  const out = {};
  for (const u of META_UPGRADES) {
    const lv = meta.up[u.id] || 0;
    if (u.stat && lv) out[u.stat] = (out[u.stat] || 0) + u.per * lv;
  }
  return out;
}

/** The upgrades that are not plain stats: { rerolls, banishes, gold, shardMul, revives }. */
export function metaPerks(meta) {
  const out = { rerolls: 0, banishes: 0, gold: 0, shardMul: 0, revives: 0 };
  for (const u of META_UPGRADES) {
    const lv = meta.up[u.id] || 0;
    if (u.perk && lv) out[u.perk] += u.per * lv;
  }
  return out;
}

/** Buy one level. Returns true if it went through. */
export function buyUpgrade(meta, id) {
  const def = META_BY_ID[id];
  if (!def) return false;
  const lv = meta.up[id] || 0;
  if (lv >= def.max) return false;
  const cost = metaCost(def, lv);
  if (meta.shards < cost) return false;
  meta.shards -= cost;
  meta.up[id] = lv + 1;
  return true;
}

/** Sell every upgrade back at full price. Returns the shards returned. */
export function refundAll(meta) {
  let back = 0;
  for (const u of META_UPGRADES) back += metaSpent(u, meta.up[u.id] || 0);
  meta.up = {};
  meta.shards += back;
  return back;
}

/**
 * Shards a run is worth so far. `r`: { kills, level, bosses, seconds, stages, won }, where
 * `stages` counts portals taken (loops included). Called again after "Keep going", so it must
 * never go down as a run continues.
 */
export function shardsFor(r, mul = 1) {
  const base = r.kills * 0.02 + Math.max(0, r.level - 1) * 1.2 + r.bosses * 30 + (r.seconds / 60) * 2.5 + (r.stages || 0) * 10 + (r.won ? 60 : 0);
  return Math.floor(base * mul);
}

/** Can this hero be played? */
export function heroUnlocked(meta, ch) {
  return !ch.unlock || meta.heroes.includes(ch.id);
}

/**
 * Open every hero whose deed the records now satisfy. Returns the heroes that were just unlocked.
 */
export function unlockByFeats(meta, records) {
  const out = [];
  for (const ch of CHARACTERS) {
    if (!ch.unlock || meta.heroes.includes(ch.id) || !ch.unlock.test(records)) continue;
    meta.heroes.push(ch.id);
    out.push(ch);
  }
  return out;
}

/** Pay shards for a hero. Returns true if it went through. */
export function buyHero(meta, ch) {
  if (!ch.unlock || meta.heroes.includes(ch.id) || meta.shards < ch.unlock.cost) return false;
  meta.shards -= ch.unlock.cost;
  meta.heroes.push(ch.id);
  return true;
}
