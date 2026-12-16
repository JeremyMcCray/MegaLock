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
  WALL_UP_VY: 9.2, // [DL] toward-wall input: high vertical, low horizontal
  WALL_UP_PUSH: 2.6,
  WALL_OUT_VY: 6.2, // [DL] away input: high horizontal, low vertical
  WALL_OUT_SPEED: 10.5,
  WALL_OUT_KEEP: 0.9, // [TUNED] fraction of incoming speed a wall bounce may keep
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
