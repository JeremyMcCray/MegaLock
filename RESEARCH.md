# Research notes

What was looked up before building, in short form, with where it came from and how it was used.
Numbers are as the sources stated them in December 2026; both games patch often, so re-check before
treating any of this as current.

## 1. Deadlock movement

Unit conversion: the Deadlock wiki gives 1 hammer unit ≈ 0.0254 m. `config.js` uses that.

| Mechanic | What the sources say | In this build |
|---|---|---|
| Stamina | Most heroes have 3 bars; a bar refills in 4.5 s (3.8 to 6 s depending on hero). | 3 bars, 3.5 s per bar (shortened on purpose). |
| Ground dash | 1 bar. 10 m. 13.9 to 16.1 m/s for 0.62 to 0.72 s. | 10 m in 0.65 s. |
| Air dash | 1 bar. 8 m. 15.7 to 18.6 m/s for 0.43 to 0.51 s. One per jump (two with an item). | 8 m in 0.47 s, one per airtime. |
| Dash jump | 1 extra bar. Window opens 0.3 s into the dash and lasts 0.25 s; the stamina bars turn blue. A mistimed press locks it out. Speed is set to a fixed 813 hu/s (20.6 m/s). Leaving a ledge mid-dash keeps the window ("coyote dash jump") and does not use an air action. | Same window, same lockout, blue HUD cue, 19.5 m/s horizontal plus lift. A press up to 0.1 s early is buffered (deviation). |
| Air jump | 1 bar, one per jump. | Same. Also steers toward input without losing speed (deviation). |
| Down dash | Double-tap crouch in the air, 0.5 bar. | Same. |
| Wall jump | Space next to a wall while airborne. First is free, later ones 0.5 bar. Holding toward the wall gives a tall jump, holding away gives a long one. 1.25 s fatigue weakens repeat jumps; resets on landing. Does not use the air jump. | Same costs and both directions. Fatigue only applies when re-using the same wall (deviation). |
| Wall slide | Sliding along a wall caps fall speed at 600 hu/s. | Cap is 7.5 m/s, and only while pressing into the wall. |
| Slide | Needs 350 hu/s (8.9 m/s) on flat ground, any speed on a ramp. Friction 0.1875, then a "late friction penalty" after a delay: 0.60 s from a run, 0.75 s after landing or mantling, 1.00 s after a grounded dash; slopes keep resetting the timer. Late friction about 3.19 after a dash, 0.69 after a dash jump. Gains speed downhill. Holding crouch in the air stores a slide for landing. | All of these, with those numbers, then every friction value is halved (`SLIDE_DRAG`, deviation). Generic late friction (1.6) is a guess. |
| Mantle | Hold forward into a ledge. Climb takes 0.2 s (low) to 0.5 s (tall, up to 160 hu = 4 m). Not actionable during it. Holding crouch gives a "mantle glide" slide off the top. | Same timings; ledges up to 2.5 m only. Superglide added with invented numbers. |
| Air strafing | Release forward, hold a strafe key, turn the camera the same way. Stronger below 450 hu/s, weaker above; weaker than other Source games overall. | Source air-accelerate with a two-regime scale at 450 hu/s. |
| Sprint | Builds after 5 s out of combat, typically +1.6 m/s, lost on taking damage. | +1.6 m/s after 3 s with no damage and no enemy within 11 m. |
| Speeds | Heroes run 6.2 to 8.2 m/s. Crouch speed 4.8 m/s. | Run 7.0, crouch 4.8. |

Not built: heavy melee (and the melee jump / cancel tech that hangs off it), ziplines, ropes, vents,
jump-pad rules, corner boost, edge boost, crouch storage, parry.

Sources:
- https://deadlock.wiki/Movement
- https://deadlock.wiki/Stamina
- https://deadlock.wiki/Move_Speed
- https://deadlock.wiki/Dash_Jump
- https://deadlock.wiki/Sliding
- https://deadlock.wiki/Wall_Jumping
- https://deadlock.wiki/Mantling
- https://deadlock.wiki/Air_Strafing
- https://deadlock.wiki/Standard_mode
- https://mobalytics.gg/deadlock/guides/movement-guide
- https://blast.tv/gaming/news/deadlock-movement-explained
- https://beebom.com/deadlock-advanced-movement-guide
- https://gamer-guides.com/deadlock/deadlock-movement-guide/

## 2. Source / Quake movement maths

The whole base layer of `player.js` is the classic player-move code:

- **Friction** (`PM_Friction`): `drop = max(speed, stopspeed) * friction * dt`. Defaults: friction 4, stopspeed 100 hu/s.
- **Ground accelerate** (`PM_Accelerate`): `addspeed = wishspeed - dot(vel, wishdir)`; add `min(addspeed, accel * dt * wishspeed)` along wishdir. Default accel 10 (HL2) or 5 (CS).
- **Air accelerate** (`PM_AirAccelerate`): same, except the wish speed in the `addspeed` test is clamped to 30 hu/s while the acceleration term still uses the full wish speed. Because only the component of velocity along the wish direction is limited, pushing sideways while turning keeps that component small and keeps adding speed. That is air strafing; nothing else is needed. Gain per second is roughly turn rate × 30 hu/s.
- **Bunny hop**: friction only runs on ticks spent on the ground, so jumping on the landing tick skips it.
- **Ramps**: moving up faster than 140 hu/s counts as airborne (ramp slides, trimps). Slopes with normal.z below 0.7 cannot be stood on, which is what surfing is. Landing clips velocity against the surface.
- Air-strafe gain depends on tick rate (the clamp is per tick), which is why this build runs physics at a fixed 120 Hz.

Sources:
- https://quakeworld.nu/wiki/QW_physics_air
- https://kz-rush.com/en/page/strafe-physics
- https://docs.momentum-mod.org/guide/gamemodes/bhop/
- https://developer.valvesoftware.com/wiki/Bunnyhop
- https://gist.github.com/zer0k-z/808bc8bfc494e0bbb5a423c2b1ca6685

## 3. Megabonk

Structure:
- Third-person 3D survivors-like: auto-attacking weapons, XP gems, pick-one-of-three level-ups, procedurally generated maps with chests, shrines and merchants to explore.
- A stage has a timer (about 10 minutes). You find the boss portal and summon the boss; killing it opens a portal to the next stage. When the timer runs out an endless, escalating "final swarm" begins.
- Builds are weapons + tomes (limited slots each) + items (no limit). Characters each start with a signature weapon and a passive that grows with level.
- Shrines found in the sources: charge shrine (stand in the ring, then pick one of three stat boosts), a golden version, a magnet shrine that pulls in all XP, a greed shrine (more gold, +5% difficulty per use), a challenge shrine (spawn a pack for loot), a statue that gives free item choices, a boss-duplicating shrine, a hidden-boss statue.
- Power-up pickups: magnet, nuke, a protect/shield one, a rage one.

Numbers used:
- Upgrade rarity multiplies the common value: ×1, ×1.2, ×1.4, ×1.6, ×2 (common to legendary). Luck shifts rarity odds.
- Tome values per common level: damage +8%, attack speed +7.5%, +1 projectile, size +10%, crit +7%, HP +25, shield +25, armour +12%, XP +9%, luck +7%, knockback +20%, duration +15%, pickup range +75%, move speed +15%.
- Stat stacking: armour reduction = a/(0.75+a); evasion = e/(1+e); projectile count is additive across weapon, tome and shrine; crit chance over 100% "overcrits".
- Common weapon upgrades touch one or two stats; higher rarities always two.

Megabonk's own movement, for contrast: jump, slide (Ctrl), slopes give speed when sliding, sliding
on flat ground bleeds speed, bunny hopping preserves speed, turning the camera in the air builds it.
That is already Source-flavoured, which is why the two games fit together.

Sources:
- https://www.pcgamer.com/uk/games/roguelike/megabonk-review/
- https://www.destructoid.com/how-to-go-to-the-next-stage-in-megabonk/
- https://www.destructoid.com/how-to-survive-the-final-swarm-for-6-minutes-in-megabonk
- https://www.destructoid.com/all-tomes-in-megabonk-and-how-to-unlock-them/
- https://www.destructoid.com/all-weapons-in-megabonk-and-how-to-unlock-them/
- https://gurugamer.com/pc-console/megabonk-complete-weapon-and-tome-upgrades-guide-25658
- https://deltiasgaming.com/?p=355916 (shrine effects)
- https://gamer-guides.com/megabonk/guide/
- https://www.dtgre.com/2025/10/megabonk-advanced-movement-bunny-hop-sliding-guide.html (fan blog, unverified)
- https://gurugamer.com/pc-console/complete-guide-for-bunny-hopping-in-megabonk-25643
- https://rogueranker.com/megabonk-tips/
- https://bloxodes.com/wiki/megabonk

Two pages could not be read in full (their bodies were cut off by the fetch): the gamer-guides
Deadlock movement guide and the gamer-guides Megabonk movement guide. Nothing here relies on them
beyond the stamina refill time quoted in the first one's summary.

## 4. Design decisions that came out of the research

- **Speed had to be made useful, not just possible.** Source movement makes the player two to three
  times faster than anything in a survivors-like. Left alone, the horde just trails behind and
  melee weapons never connect (the first bot runs showed exactly this). So: enemies spawn ahead of
  where a fast player is heading, far enemies hurry (up to ×1.7), anything left 62 m behind is
  moved back in front, XP only comes from kills, and bosses make you hold ground. (Charge shrines
  used to as well: 4.5 seconds stood in a ring. That was the one place the game asked for no
  speed at all, so they are now a rally: run through one and race a clock to the next. The horde
  still gets its say, because it spawns ahead of a fast hero.)
- **Movement feeds the build.** Tome of Momentum and the courier's passive turn speed over 8 m/s
  into damage; several items trigger on movement events (dash through enemies, wall-jump nova,
  hard-landing shockwave, slide wake, bunny-hop stacks).
- **Maps are built for the moveset.** Towers have three mantle-height tiers with a free chest on
  top, alleys are wall-jump chimneys, pillar fields are for hopping, kicker ramps are stamped into
  the terrain for slide launches, the crater rim is steep enough to surf.
- **Boss attacks are movement checks.** Shockwave rings are jumped, red circles are dashed out of,
  the leap punishes running in a straight line.
