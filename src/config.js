// Movement tuning. Everything is in metres and seconds.
// Deadlock's wiki states 1 hammer unit ~= 0.0254 m, so "hu" numbers below are converted with that.
// Each constant notes where the number comes from: [DL] = Deadlock wiki, [SRC] = Source/Quake
// movement code conventions, [MB] = Megabonk behaviour, [TUNED] = picked by feel for this game.

export const HU = 0.0254;

export const MOVE = {
  // --- body ---
  RADIUS: 0.4,
  HEIGHT: 1.8,
  CROUCH_HEIGHT: 1.1,
  EYE: 1.55,
  STEP_HEIGHT: 0.5, // [SRC] 18 hu step size = 0.46 m
  AIR_STEP: 0.15, // ledge forgiveness while airborne

  // --- ground (PM_Friction / PM_Accelerate) ---
  RUN_SPEED: 7.0, // [DL] heroes run 6.2-8.2 m/s
  CROUCH_SPEED: 4.8, // [DL] crouch speed 4.8 m/s
  SPRINT_BONUS: 1.6, // [DL] typical sprint stat 1.6 m/s, builds when out of combat
  SPRINT_DELAY: 3.0, // [TUNED] seconds without taking damage before sprint builds ([DL] uses 5 s out of combat)
  SPRINT_BUILD: 1.2, // [TUNED] m/s per second ([DL] 0.6)
  GROUND_ACCEL: 10, // [SRC] sv_accelerate 10
  FRICTION: 4.5, // [SRC] sv_friction 4
  STOP_SPEED: 100 * HU, // [SRC] sv_stopspeed 100 hu/s

  // --- air (PM_AirAccelerate) ---
  GRAVITY: 20.3, // [SRC] sv_gravity 800 hu/s^2
  JUMP_SPEED: 7.7, // [TUNED] apex ~1.46 m
  AIR_ACCEL: 10, // [SRC] sv_airaccelerate 10 (HL2/TF2 default)
  AIR_WISH_CAP: 30 * HU, // [SRC] air wish speed is clamped to 30 hu/s - this is what makes air strafing work
  AIR_FAST_SPEED: 450 * HU, // [DL] air control is "considerably stronger" below 450 hu/s
  AIR_FAST_SCALE: 0.55, // [TUNED] how much weaker air accel is above that speed
  LAUNCH_VY: 140 * HU, // [SRC] moving up faster than 140 hu/s means "not on ground" (ramp slides / trimps)
  STICK_DIST: 0.35, // [SRC] StayOnGround traces down one step height
  WALKABLE_NY: 0.7, // [SRC] slopes with normal.z < 0.7 are not standable -> you surf them
  COYOTE: 0.1, // [TUNED]
  JUMP_BUFFER: 0.12, // [TUNED]
  DRAG_START: 14, // [TUNED] soft speed cap: quadratic drag only above this horizontal speed
  DRAG_K: 0.02, // [TUNED]

  // --- stamina ---
  STAMINA_MAX: 3, // [DL] most heroes have 3 bars
  STAMINA_REGEN: 3.5, // [TUNED] seconds per bar ([DL] is 4.5 s; shortened because a horde game is all movement)

  // --- air jump ---
  AIR_JUMP_SPEED: 8.0, // [TUNED]
  AIR_JUMP_COST: 1, // [DL]

  // --- dash ---
  DASH_DIST: 10, // [DL] ground dash covers 10 m
  DASH_TIME: 0.65, // [DL] 0.62-0.72 s
  DASH_COST: 1, // [DL]
  DASH_EXIT_MUL: 1.15, // [TUNED] speed kept after a dash that does not chain into a slide or jump
  AIR_DASH_DIST: 8, // [DL] air dash covers 8 m
  AIR_DASH_TIME: 0.47, // [DL] 0.43-0.51 s
  AIR_DASH_GRAVITY: 0.25, // [TUNED] gravity scale while air dashing
  DASH_JUMP_OPEN: 0.3, // [DL] window opens 0.3 s into the dash...
  DASH_JUMP_CLOSE: 0.55, // [DL] ...and stays open 0.25 s
  DASH_JUMP_EARLY: 0.1, // [TUNED] a press this close before the window is held and fired when it opens
  DASH_JUMP_SPEED: 19.5, // [DL] dash jump sets speed to a fixed 813 hu/s (20.65 m/s) - split here into 19.5 horizontal + lift
  DASH_JUMP_VY: 6.4, // [TUNED]
  DASH_JUMP_COST: 1, // [DL] 1 extra bar on top of the dash
  DOWN_DASH_COST: 0.5, // [DL]
  DOWN_DASH_SPEED: 30, // [TUNED]
  DOUBLE_TAP: 0.3, // [DL] down dash is a crouch double tap in mid air

  // --- slide ---
  SLIDE_MIN_SPEED: 350 * HU, // [DL] slide needs 350 hu/s (8.9 m/s) on flat ground
  SLIDE_SLOPE_NY: 0.995, // [DL] "on a ramp, any speed works" - ground normal.y below this counts as a ramp (~5.7 deg)
  SLIDE_DRAG: 0.5, // [TUNED] scales every slide friction value below; 1 is the Deadlock numbers
  SLIDE_FRICTION: 0.1875, // [DL] base slide friction coefficient
  SLIDE_FRICTION_LATE: 1.6, // [TUNED] friction after the penalty delay
  SLIDE_FRICTION_LATE_DASH: 3.1875, // [DL] late friction after a grounded dash
  SLIDE_FRICTION_LATE_DASHJUMP: 0.6875, // [DL] late friction after a dash jump
  SLIDE_DELAY_RUN: 0.6, // [DL] penalty delays
  SLIDE_DELAY_LAND: 0.75,
  SLIDE_DELAY_DASH: 1.0,
  SLIDE_DELAY_MANTLE: 0.75,
  SLIDE_END_SPEED: 2.5, // [TUNED]
  SLIDE_STEER: 0.6, // [TUNED] how much A/D can curve a slide (uses the air accelerate path)

  // --- wall jump / wall slide ---
  WALL_PROBE: 0.45, // [TUNED] how close a wall must be
  // [DL] toward-wall input: high vertical, low horizontal. [TUNED] Both vertical speeds are the
  // Deadlock-style 9.2 and 6.2 times the square root of 1.3, so wall jumps reach 30% higher.
  WALL_UP_VY: 10.49,
  WALL_UP_PUSH: 2.6,
  WALL_OUT_VY: 7.07, // [DL] away input: high horizontal, low vertical
  WALL_OUT_SPEED: 10.5,
  WALL_OUT_KEEP: 0.9, // [TUNED] fraction of the speed the wall stopped that a kick off it gives back
  WALL_JUMP_COST: 0.5, // [DL] first is free, each later one costs 0.5
  WALL_FATIGUE: 1.25, // [DL] fatigue window, resets on landing
  WALL_FATIGUE_MUL: 0.62, // [TUNED] jump height multiplier while fatigued
  WALL_SLIDE_FALL: 7.5, // [TUNED] max fall speed while pressing into a wall ([DL] caps at 600 hu/s = 15.2 m/s)

  // --- mantle ---
  MANTLE_MIN: 0.45,
  MANTLE_MAX: 2.5, // [TUNED] ledge top above feet ([DL] allows up to 160 hu = 4 m)
  MANTLE_TIME_MIN: 0.2, // [DL] 0.2 s for low ledges ...
  MANTLE_TIME_MAX: 0.5, // [DL] ... 0.5 s for the tallest
  MANTLE_GLIDE_SPEED: 10, // [TUNED] minimum speed out of a mantle glide (hold crouch while mantling)
  SUPERGLIDE_WINDOW: 0.12, // [TUNED] jump in the last moments of a mantle
  SUPERGLIDE_SPEED: 13.5,
  SUPERGLIDE_VY: 5.2,

  // --- pads ---
  PAD_VY: 17,
};

// Aaron's anchor line (abilities.js: anchor; player.js: the tether). The anchor is shot where the
// crosshair points and bites into a wall, a roof or the ground; the line then winds the hero in
// and lets him swing round it, and takes in any slack. While he is on it, Dash vents steam from
// the gear's tank instead of dashing. All [TUNED], none of it by play.
export const TETHER = {
  RANGE: 60, // metres the anchor flies before it gives up and is wound back
  FLY: 120, // m/s the anchor flies at
  AT: 1.0, // the line leaves the gear this high over the feet (m)
  MIN: 3, // the line winds in no shorter than this (m)
  REEL: 11, // m/s the line winds in at
  YANK: 10, // when it bites, the hero is moving toward the anchor at least this fast (m/s)
  SNAP: 0.1, // a line stretched past its length pulls back the stretch over this many seconds
  PULL_MAX: 30, // and never faster than this (m/s)
  LIFT: 0.25, // a line pulling up at least this steeply (the sine of its angle) lifts the hero off the ground
  DRAG_START: 24, // on the line, the soft speed cap starts here (m/s) instead of at MOVE.DRAG_START
  MAX_SPEED: 28, // and no faster than this (m/s) at all: winding in a swing speeds it up (a spinning skater pulling the arms in), and unchecked a short line whips him round at 60
  SWING_DAMP: 0.12, // a share of the swing lost each second, so a hero left hanging comes to rest
  // the steam tank
  STEAM: 100, // a full tank
  SHOT: 10, // steam the gear spends to fire the anchor
  BURST: 8, // m/s a press of Dash adds, the way the hero steers
  BURST_COST: 15,
  JET_DELAY: 0.15, // Dash held this long after the burst becomes a steady jet...
  JET: 24, // ...of this many m/s every second
  JET_COST: 32, // steam a second
  REFILL: 7, // steam a second the tank refills while the hero is off the line
  KILL: 1.5, // steam for every kill, on the line or off it (an elite is worth four, a boss twenty)
};

// Coil's jumping stilts (player.js: `stilts`; stomp.js; data.js: the `stomp` stat). She cannot
// slide, and on the ground the stilts bounce her along in low hops whether she wants them to or
// not. Each touch of the ground keeps the springs on it for CONTACT seconds under ordinary
// friction, which is where her speed goes: the ground is the slow part. Holding crouch plants
// them: she stands still and winds the springs, and a jump out of that launches her. Landing on
// an enemy is a stomp: it hurts it, bounces her off it with all her speed along the ground, and
// gives her air jump and air dash back. All [TUNED], none of it by play.
export const STILTS = {
  HOP: 4.4, // m/s up a bounce off the ground gives her (about half a metre)
  CONTACT: 0.08, // s the springs stay on the ground before they throw her off it again
  PLANT_FRICTION: 3, // times the usual friction while planted, so she stops short
  WIND: 1, // s to wind the springs all the way
  LAUNCH: 17, // m/s up a jump out of fully wound springs gives her: as high as a bounce pad
  LAUNCH_DRIFT: 0.6, // of her run speed, along the keys held, that a launch adds
  // stomps (stomp.js)
  REACH: 0.45, // m past an enemy's edge her feet can come down and still land on it
  ABOVE: 0.2, // m over an enemy's top her feet can be and count as on it...
  BELOW: 0.3, // ...and under it: generous, as the chase camera makes a landing hard to judge
  FALL: 9, // m/s of fall a stomp does its plain damage at; faster hurts more...
  FALL_MIN: 0.6, // ...but never less than this share of it...
  FALL_MAX: 3.5, // ...nor more than this many times it
  BOUNCE: 3.5, // m/s up a stomp gives her...
  BOUNCE_PER_M: 3.5, // ...and this much more for every metre of the enemy's height
  BOUNCE_MAX: 20, // and never more than this (an elite brute is a very tall springboard)
  CHAIN: 0.04, // each stomp of a chain bounces her this much higher than the first did
  STACKS: 10, // the most stacks a chain builds
  STACK_DMG: 0.06, // damage on every weapon for each stack
  LEVEL: 0.08, // a stomp's damage grows by this much of itself every hero level, as thorns do
  SAFE: 0.25, // s the enemies round a stomp cannot hit her, so landing in a crowd is not a beating
  SAFE_R: 1.6, // m round her that is
  UNDER: 0.25, // m under her feet a flyer hunting her hovers (everyone else has them at the chest), so wisps and shades are a ladder into the sky
  BLOAT_HURT: 0.4, // of a bloat's blast she takes when she stomps it off...
  BLOAT_VY: 22, // ...and the m/s up it throws her...
  BLOAT_PUSH: 5, // ...and on along the way she is going
};

// Hush's dummy, Natter (natter.js; data.js: the `puppet` stat is his share of her max HP). Dash
// throws him instead of dashing her, for a bar of stamina; Dash again, free, puts her where he is
// and him back on her arm. While he is out everything near him hunts him; if he breaks she has no
// dash until he is back. All [TUNED], none of it by play.
export const NATTER = {
  SPEED: 17.1, // m/s he is thrown at, where the camera looks but tipped up by...
  LIFT: 0.58, // ...this (rad): at the camera's resting tilt (scene.js, about 0.22 down) he goes 16 m/s along and 6 up, and comes down about 12 m away on the flat. Look up to lob him higher and a little further, down to drop him short...
  STEEP: 1.2, // ...but never steeper than this (rad), so looking straight up never drops him back on her
  UP_AIR: 4, // m/s more up from a jump, with half of her own rise on top
  CARRY: 1, // of her own speed along the ground he takes with him: all of it, as anything thrown would
  GRAVITY: 20.3, // m/s² he falls at
  RANGE: 40, // m apart the two of them can swap at most
  LOST: 2, // s she can be further than RANGE from him before he hops back to her arm on his own
  HECKLE: 10, // m round him that everything hunts him
  BREAK: 8, // s he is in pieces before he is back on her arm
  MEND: 0.05, // of his health he gets back every second on her arm
  R: 0.4, // m: how big he is to what hits him
  SEAT: 0.35, // m his middle sits over what he sits on
  WALL: 0.5, // m out from a wall she lands when she swaps to him there
  BOOST: 4, // m/s she gains on a swap, along the ground the way the camera faces (along the wall, on one), on top of what she had
  AIR_DRAG: 0.7, // of the soft speed cap's drag (MOVE.DRAG_K) she feels in the air from a throw until she next stands on the ground
};

// Bobbin's thread (thread.js; data.js: the `thread` stat is what a loop does). She pays it out behind
// her as she goes; crossing it pulls the loop she has drawn tight on everything inside, and
// Drawstring (abilities.js) reels her in to its far end to close the shape. All [TUNED], none of it
// by play.
export const THREAD = {
  LENGTH: 46, // m of it, at size 1: enough for a ring 14 m across
  LIFE: 9, // s before it comes undone, at duration 1
  STEP: 0.7, // m between its points (a stitch)
  SNAP: 8, // m moved between two points that can only be a teleport, which cuts it
  TOUCH: 0.9, // m from the line that counts as crossing it: a near miss closes the loop too
  MIN_RUN: 8, // m of thread the smallest loop takes...
  MIN_AREA: 9, // ...and the ground it has to go round (m²), so running back along the line is no loop
  PAD: 0.3, // m outside the line that is still caught
  TALL: 5, // m over and under the line's ground that is
  LEVEL: 0.1, // a loop's damage grows by this much of itself every hero level
  CROWD: 0.05, // and by this much for every enemy in it past the first...
  CROWD_MAX: 20, // ...up to this many
  BIND: 1.6, // s what it catches is bound for...
  BIND_SLOW: 0.35, // ...going at this share of its speed
  DRAG: 0.7, // of the way to the middle a loop drags what weighs 1...
  DRAG_MAX: 5, // ...but no more than this far (m)
  STAMINA: 0.5, // of a stamina bar a loop that catches something gives back
  CINCH: 0.3, // s it takes to pull tight on screen
  // Drawstring
  REEL_MIN: 9, // m of thread that have to be out to pull on
  REEL: 38, // m/s she is reeled in at
  REEL_TIME: 1.3, // s that takes at most
  REEL_EXIT: 15, // m/s she leaves it at
  REEL_MUL: 1.25, // times a loop's own damage
  REEL_PAD: 1.2, // m either side of the shape, her own way across it too, that are caught
};

// Ruckus's beat (beat.js; data.js: the `beat` stat is what a note struck on it does). A beat runs
// for the whole run, and it is set by his own jump: a hop on flat ground is exactly HOP beats long
// (2 × jump speed / gravity = 0.76 s at jump 1, so a beat every 0.38 s), which is why a hop begun on
// the beat lands on it. A jump, air jump, wall jump, dash or down dash made on the beat rings out a
// note and adds a stack of Groove. Drum Solo (abilities.js) is the rest. All [TUNED], none of it by
// play.
export const BEAT = {
  HOP: 2, // beats to a hop on flat ground
  WINDOW: 0.065, // s either side of a beat that still counts as on it
  MAX: 8, // stacks of Groove
  HOLD: 3, // beats without a move on the beat before a stack of Groove is lost: one missed hop...
  FADE: 2, // ...and how many more beats to each stack after that: every hop missed costs one
  R: 4.5, // m a note reaches, at size 1
  TALL: 4, // m over and under him that it does
  LEVEL: 0.08, // a note's damage grows by this much of itself every hero level (as thorns do)
  KNOCK: 4, // how hard it pushes
  BAR: 4, // beats to a bar: Earworm spreads once a bar (weapons.js)
  ECHO: 0.6, // of a blow that its echo does (the `echo` stat: Tome of Echoes), a beat later
  // Drum Solo
  SOLO: 5, // s it lasts...
  SOLO_ON: 2, // ...and how much longer when it is started on the beat
  SOLO_R: 1.35, // times a note's reach that each thump of it has
};

export const GAME = {
  TICK: 1 / 120, // fixed physics step; air strafe gain depends on tick rate, so it is never variable
  STAGE_TIME: 600, // [MB] 10 minute stage timer, then the final swarm
  WORLD_HALF: 200, // heightfield spans [-200, 200]
  PLAY_RADIUS: 184, // hard boundary for the player
  CELL: 2.5,
  MAX_ENEMIES: 380,
  WEAPON_SLOTS: 4,
  TOME_SLOTS: 4,
};

// How the horde grows (the spawn director in src/enemies.js reads these). All [TUNED], none of it by play.
export const SCALING = {
  STAGE_STEP: 3.2, // minutes of difficulty each later stage starts with
  LOOP_STEP: 10, // and each loop through the three stages
  // The hero's build never steps back between stages, so the horde does not either: a stage starts
  // no lower than this share of the minutes already played in the stages before it.
  CARRY: 0.6,
  HP_LIN: 0.2, // enemy health = 1 + HP_LIN * m + HP_SQ * m^2, m being the director's minutes
  HP_SQ: 0.024,
  DMG_LIN: 0.055, // enemy damage, the same shape. The squared term is what keeps armour and regen from outgrowing it.
  DMG_SQ: 0.0035,
};

// Being hit. A blow that lands buys GRACE seconds in which nothing else can; every blow turned away
// in that time takes PILE_ON seconds off what is left of it, but never to less than FLOOR seconds
// after the one that landed. So one enemy hits as often as it ever did, and a crowd hits faster.
export const HURT = {
  GRACE: 0.75,
  PILE_ON: 0.07,
  FLOOR: 0.3,
};

// Enemies up close. One hits the hero by touch when he is within REACH metres of its edge. A knock
// fades as it carries an enemy (to e^(-KNOCK_FADE t) of itself after t seconds), so a knock of v m/s
// carries it v / KNOCK_FADE metres in all.
export const MELEE = {
  REACH: 0.55,
  KNOCK_FADE: 7,
};

// Threat: the difficulty level a player picks (title screen, pause menu, co-op lobby). Each is a
// set of multipliers on the horde: health, damage, speed, numbers (spawn rate and how many at
// once), how often elites come, and `ramp`, how fast the director's clock runs (so everything
// above grows sooner). `shards` is what a run at that level pays. All [TUNED], none of it by play.
export const THREAT = [
  { id: 'calm', name: 'Calm', color: '#63d86b', hp: 0.75, dmg: 0.7, speed: 0.95, count: 0.85, elite: 0.8, ramp: 0.85, shards: 0.75 },
  { id: 'standard', name: 'Standard', color: '#c3cad6', hp: 1, dmg: 1, speed: 1, count: 1, elite: 1, ramp: 1, shards: 1 },
  { id: 'hard', name: 'Hard', color: '#ffd166', hp: 1.3, dmg: 1.25, speed: 1.05, count: 1.1, elite: 1.3, ramp: 1.15, shards: 1.25 },
  { id: 'brutal', name: 'Brutal', color: '#ff8a3c', hp: 1.7, dmg: 1.55, speed: 1.1, count: 1.2, elite: 1.6, ramp: 1.3, shards: 1.6 },
  { id: 'nightmare', name: 'Nightmare', color: '#ff5a5a', hp: 2.2, dmg: 1.9, speed: 1.15, count: 1.3, elite: 2, ramp: 1.5, shards: 2 },
];
export const THREAT_DEFAULT = 1;

/** A threat level made safe to use: a whole number that names a row of THREAT. */
export const threatIndex = (i) => (Number.isFinite(+i) && i !== null && i !== '' ? Math.min(THREAT.length - 1, Math.max(0, Math.round(+i))) : THREAT_DEFAULT);

/** The row of THREAT in force in a game (anything with a `threat` field; Standard without one). */
export const threatOf = (g) => THREAT[threatIndex(g ? g.threat : undefined)];

/** What a level changes, in words, for the menus. */
export function threatText(i) {
  const t = THREAT[threatIndex(i)];
  if (t.id === 'standard') return 'The horde as it was designed. Shards ×1.';
  const x = (v) => '×' + (Math.round(v * 100) / 100);
  const ramp = Math.round(Math.abs(t.ramp - 1) * 100);
  return `Enemy health ${x(t.hp)}, damage ${x(t.dmg)}, speed ${x(t.speed)}, numbers ${x(t.count)}, elites ${x(t.elite)} as often, and it all grows ${ramp}% ${t.ramp > 1 ? 'faster' : 'slower'}. Shards ${x(t.shards)}.`;
}

// Co-op (src/coop.js): two players in one stage against one horde. All [TUNED], none of it by play.
export const COOP = {
  SPAWN: 0.7, // each player's own horde as a share of a solo one, so the pair faces 1.4 hordes
  HP: 1.35, // enemy health, for two sets of weapons on the field
  BOSS_HP: 1.9,
  SEE: 85, // metres: a player's enemies this close to the partner are shown on the partner's screen
  SHOWN: 150, // at most this many of them, nearest first
  REVIVE_RADIUS: 3.5, // metres from a downed hero the partner has to stand within
  REVIVE_TIME: 3, // seconds of standing there
  REVIVE_HP: 0.4, // share of full health a revived hero gets up with
  REVIVE_SAFE: 3, // seconds nothing can hurt them afterwards
  PORTAL_WAIT: 8, // seconds between one player taking the portal and both leaving
};
