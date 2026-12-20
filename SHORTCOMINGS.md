# Shortcomings

Written for whoever picks this up next. It lists what is unverified, what deviates from the games
it borrows from, what is missing, and what is probably wrong, with file pointers and a suggested
fix where there is an obvious one. Ordered by how much it matters.

## 0. What was and was not verified

| Check | Result | What it does not tell you |
|---|---|---|
| `npm test`: 60 scripted movement checks on a hand-built test world | All pass | Whether the numbers feel right |
| `npm test`, second part (`tests/systems.test.mjs`): 311 checks of the Workshop maths, a damaged save, hero unlocks, the evolution table, the stat sheet, default key clashes, card keys against game keys, 90 s of mashed input on the practice course, keys held through a card screen, the card tray's queue (level-ups, reroll, banish, skip, shrine and chest cards in order) run on the real `Game` methods with a stand-in UI, the shrine circuit (par, the rarity floor, the same dice with and without a chain, and legs made, missed and skipped on the real `Interactables` with a stand-in game), and Shank's, Jinwoo's, Megumi's, Scrawl's and Kai's weapons and abilities on a flat stand-in field (what a blast and a cross-slash hit, shanks ricocheting through the real projectile code, soldiers rising, hunting, catching up and running out, wolves biting what is close, beasts charging straight through two enemies each, crayon lines cutting only what they pass over, the tangle at the end of an evolved line, a fight cloud dragging in and pummelling what it catches, waves hitting and shoving what is on their line and nothing past their end, and Cold Snap's ice growing behind the waves, biting what stands on it, speeding Kai up on it and melting, and freezing on under him in stretches that follow the slope while he slides it above 17.5 m/s, gaps where he is higher than a hop, then melting once he slows; Snik's darts going one to each of the nearest enemies, stinging once and poisoning for six half-second ticks, stacking up to four doses, Blightspitter's cloud spreading poison only from what died with it, and Hog Launch throwing him nearly four metres up, raining lobbed darts on every enemy in reach and none beyond, Spit Darts spitting from up there, the crash throwing back what is close and the poison working on after he lands; and, in the movement checks, a 17.5 m/s free slide losing only what the soft speed cap takes, and Kai's never dropping under his 17.6 m/s cap on the flat, and losing half as much as anyone's up a hill and gaining as much down it) | All pass | Anything that needs the game running |
| The card tray (level-up, shrine and chest cards offered during play instead of on a screen that stops it) | Its queue passes the node checks above. Its look was checked on static pages built from the real stylesheet and real cards at 960, 1280, 1600 and 1920 wide: it clears the health blade and the build rows. **It has not been run in the game in a browser**, and `features.py`, `bindflow.py`, `realflow.py`, `devflow.py`, `smoke.py` and `shots.py` were edited for it and **not run since**: the results in the rows below are from before the change | Whether the keys, the 250 ms guard on a new set and the tray's place on screen feel right in a fight; whether level-ups with no pause make the run too hard (the old screens were also a breather, and nothing was rebalanced) |
| `tools/features.py`: 41 checks in headless Chromium. Workshop and hero purchase through the real buttons, banish, prize chest, peddler restock, all 13 evolutions taken through level-up offers and then fought with for 45 s each, all 8 abilities used by the bot over 75 s, lancers charging, the four elite modifiers, death payout, the Workshop revive, the practice course. That run had the first roster: six of its eight heroes and one of its 13 weapons have since been removed. The script now evolves all 19 weapons and uses all nine heroes' abilities, and has not been run since | All pass, no console errors (on the first roster) | Whether any of it is fun, fair or readable. "Deals damage" is the bar the evolutions and abilities were held to |
| Soak with the new systems: 600 s, three bosses, win screen, on into the second loop | No errors; a weapon evolved through the bot's own picks; 296 shards paid (with heavily boosted health and damage) | |
| `tests/fuzz.test.mjs 16 300`: random input on 16 generated maps, 80 simulated minutes | No NaN, never under terrain, never inside a box, never outside the map, top speed 39 m/s | Only invariants; it cannot see a jitter, a snag or a bad camera |
| `tools/smoke.py` bot runs, the first five characters (of whom only Zip is still in the game), bots `fight` / `hop` / `walk` / `kite` | No console errors | The bots are crude; they are not a player |
| Soak: 35 simulated minutes on one stage (25 of them in the final swarm, level 563, 246k kills) | No errors, average 1.2 ms per simulated frame | Real GPU cost |
| Soak: 700 s cycling boss → portal → next stage through three full loops | No errors; win screen and "Keep going" work | |
| `tests/dev.test.mjs` (third part of `npm test`): 60 checks of the dev toolkit's commands against a stand-in game: cheat switches, which runs are kept out of the save, build edits and their slot limits, spawn caps, teleport, noclip flight | All pass | Anything in the panel itself, the hotkeys, or how a cheat behaves in a live run |
| `tools/devflow.py`: the dev toolkit through the real panel, keys and pointer lock (51 checks) | **Written, never run.** | Everything it was written to tell |
| `tests/versus.test.mjs` (fourth part of `npm test`): 199 checks of the 1v1 modes and the lobby. Two stand-in games joined by an in-memory link play a full Seed Race (with a rematch) and a full Horde War; who takes a round when a kill and a death, or two kills, cross on the wire; both players rolled the same level-up, boon and prize cards and built the same maps; the meter's numbers; match codes made and read; the meeting point and the direct link by match code, over stand-in brokers and stand-in connections (a wrong code, a blocked network, a caller who gives up, a broker that is down); the two-window link over node's `BroadcastChannel`; a rival who leaves or goes quiet; no payout; the host's pick of craters or Halo World's rings, and a rival's position and lap heard from another lap (section 10b) | All pass | Anything in a browser: see section 8. **The versus screens and the ghost have never been run, and the real connection has only been made inside one browser on one computer** |
| The versus screens (linking, lobby, match panel, countdown, match menu, result) | Their code was run once in node against a fake page that accepts any call, which catches a misspelt name or a thrown error and nothing else | How they look; whether a button does what it says |
| `tools/versusflow.py`: two headless pages linked as two windows play a race and a war through the real screens (about 35 checks) | **Written, never run.** It was not extended for co-op | Everything it was written to tell |
| `tests/threat.test.mjs` (seventh part of `npm test`): 58 checks of how the horde scales. The five threat levels and their table; the director's clock (stage and loop steps, the carry from earlier stages, the level's ramp) and its health and damage curves; a spawned enemy and a boss carrying the level in their numbers; spawn counts, the cap and the elite timer by level; the grace after a blow and how a crowd wears it down to its floor; picking a level on the title screen and in a run, where it is locked, and what a run is paid | All pass | Whether any of these numbers makes a good game: see section 1 |
| The threat picker (title screen, pause menu, co-op lobby), the level next to the stage name, the Threat row on the end screen | The real `UI` class was run once in node against a stand-in page that records what is written to it: the three pickers are drawn with the right level selected, a click changes the level and redraws, the locked cases are greyed with their reason. That script was not kept | **Never seen in a browser.** How the row of five buttons looks and fits on the title screen, at any window size, is unknown |
| `tests/coop.test.mjs` (sixth part of `npm test`): 146 checks of co-op (13 of them the threat level: the host's pick in the lobby, both games starting at it, a change in the middle of a run reaching the partner; 31 on Halo World's rings, section 10b). Two stand-in games joined by an in-memory link, running the real `Game.step`, enemies, director, shots and zones: each game's enemies show on the other; hits, knockback, slows and kills cross over and both players are paid; a kill on both sides at once; hostile shots, warning circles, shockwaves and a bloat's blast reach both; the boss is summoned by either player, runs on the host, leaps, takes turns, dies once and pays both; down, revive, the count draining, both down; the portal with both in, with one in, with one down; a partner who leaves, goes quiet or goes back to the lobby; records and shards; the 1v1 modes still play | All pass | Anything in a browser, anything over a real connection, anything about how it feels: see section 9. **Co-op has never been run in a browser.** The in-memory link delivers every message, in order, within one frame; a real one does not |
| The co-op screens (the lobby's third mode, the lobby's World picker, the ALLY panel and its note, the lap panel under it on Halo World, the downed pose, the revive ring, the red minimap diamond, the run menu, the BOTH DOWN screen) | The panel code is not reached by any test: the stand-in UI accepts any call. It builds | Everything: how they look, and whether they throw |
| `tests/seeded.test.mjs` (eighth part of `npm test`): 110 checks of seeded runs. Seeds cleaned and made up; the same seed rolling the same dice and building the same maps, stage after stage and into a loop; the score and that it never falls; challenge codes written and read back for every hero and threat, found inside a message or a saved file, with every single wrong character caught; the boards in the save (a best, a worse run, rivals, a damaged save, old boards dropped). Then two stand-in games on the real `Game` methods play one seed: the Workshop left out, a locked hero open, the same level-up cards, boons and prize chest, the same next stage, the clock bonus, death and the board, a code carried from one to the other, the ladder of scores to pass, a restart, a run left from the pause menu, a dev run with no score, an ordinary run afterwards untouched | All pass | Anything in a browser: see section 10. Whether the score rewards the right things |
| The rest of `npm test`: `tests/art.test.mjs` (fifth part, 92 checks: see the skins row below), `tests/halo.test.mjs` (93, section 10b), `tests/heroes.test.mjs` (26: every hero through the audit `node tools/hero.mjs check` runs, then the agents' toolkit: pictures, the stand-in game and its bot, and a hero made by the scaffold in a scratch copy of the game), `tests/anchor.test.mjs` (49: Aaron's anchor line, the steam Dash vents on it, the ray it is aimed with, and Twin Blades at speed) and `tests/gore.test.mjs` (5: Tusk's charge in the whole game) | All pass | Anything in a browser: how the anchor line, the steam and the charge look and feel in play |
| The seeded run screens (the title button, the Seeded run screen, the score panel in play, the score box on the end screen) | The real `UI` class and the real `Game` methods were run once in node against a page built by jsdom from the real `index.html`: 56 checks through real clicks, typing and key events. Typing a seed with the rest of the screen redrawing under it, the hero and threat pickers, a bad code and a good one, a challenge file opened, the panel's lines while behind and ahead, the pause menu's locked threat, the end screen's lines for a first score, a rival beaten and a worse run, Copy against a stand-in clipboard, Save as file as far as the text and the file name handed to the browser. That script was not kept | **Never seen in a browser.** jsdom lays nothing out: how any of it looks, at any window size, is unknown. The real clipboard and the real download from a page opened from disk (`file://`) were not tried |
| The skins (`src/skins.js`): the nine figures, and the row of skin buttons on the title screen's nameplate and under Your hero in the multiplayer lobby | Every hero in every skin passes the art checks in `npm test` (sound geometry, the faceted style, inside its triangle budget with its four heaviest evolved weapons (10,000; Snik & Tusk 50,000), standing on the ground, holding what the hero holds). The figures were judged from `tools/modelshots.mjs skins` sheets, standing still, front and back, bare and with a crown, a halo and three weapons on the back. The buttons: the real `UI` class and the real `Game` methods were run once in node against a page built by jsdom from the real `index.html`, 15 checks through real clicks (a pick kept per hero and shown with the flourish, a locked hero dressed ahead, the lobby sending the skin, the partner's skin named, a ready player's buttons shut). That script was not kept | **Never seen in a browser or in motion.** How the button row looks beside the hero, at any window size; the figures running, sliding and riding: Zip on his wheels and Megumi on geta. Below 900 px wide the nameplate is hidden, and the title screen's skin buttons with it |
| `tools/realflow.py`: real clicks, key events, pointer lock, pause/resume, level-up cards by key, in headless Chromium | Works | Other browsers; a real mouse |
| `tools/bindflow.py`: key bindings through the real panel (add, replace, remove, take from another action, mouse button, wheel, Esc cancel, reload, reset), in headless Chromium | 34 checks pass | Fullscreen keyboard lock; side mouse buttons; other browsers |
| Screenshots of title, play, level-up, pause, boss, final swarm, all three stages | Looked at, fixed what was wrong | Motion, animation, sound |
| Visual pass: the same scenes on a real graphics card (RTX 3070 Ti, headless Chromium, D3D11), every graphics level | No console or shader errors; 1.7 ms per frame on High and 0.8 ms on Low at 1920×1080 at the start of a run | Weaker cards; the frame rate deep in a horde; how it looks in motion |
| Minimal graphics on software GL | About 34 frames per second at 960×540, 1280×900 and 1920×1080 at the start of a run (the build before the visual pass: 35 to 37 at 1280×900) | Late-game load |

**Not done at all:**

- **No human has played it.** Nobody has held a mouse on this. Every tuned constant, every balance
  number and the camera are untested by feel. This is the single biggest gap.
- **The second pass (Workshop, evolutions, abilities, banish, lancers, elite modifiers, practice
  course, a locked hero) has the same gap, and more of it.** Every number in it was chosen
  without playing. The checks prove the features work as written, not that they are balanced, and
  nobody has watched an ability, an evolved weapon or a lancer's charge in motion.
- **The dev toolkit's panel has never been opened in a browser.** `src/dev.js` builds, its
  commands pass their node checks, and the game's own tests still pass with its hooks in, but the
  panel's markup and styles, the hotkeys, the readout, the collision outlines, noclip and time
  scale in a live run, and the save import have only been read, not run. Run
  `python3 tools/devflow.py` (about half a minute, on the graphics card) before trusting it.
- **Versus has never been played, or even opened in a browser.** The match logic passes its node
  checks; nothing of the game that needs a page has run. The link between two computers
  (`RtcLink` in `src/net.js`) has connected once, by match code, between two ends inside one
  headless Chrome page opened from disk. It has never joined two computers. Section 8 lists the
  rest.
- **Co-op has never been played or opened in a browser either**, and it leans on the same untried
  link. It is the largest piece of unrun code here: every enemy on screen may be one the other
  computer is describing ten times a second. Section 9 lists what to look for.
- **The threat levels, the steeper curve and the pile-on have never been played.** They were
  added because a player reported that a good run becomes unkillable. The causes were read out of
  the code, not measured, and every number in the fix is a guess (section 1). The pickers have
  not been opened in a browser.
- **One graphics card only.** The visual pass was checked on an RTX 3070 Ti, in still frames. Frame
  rate on integrated graphics, and on any card with 380 enemies on screen, is unknown. The game
  lowers the graphics level by itself when the title screen or the first seconds of a run are
  slow (`Game.watchFrameRate`), but that was only exercised with made-up frame times.
- **Above Minimal, software rendering is unusable** (about 2 frames per second on High). The game
  picks Minimal when the driver name says software (`SOFTWARE_GL` in `main.js`); a software
  renderer it does not recognise would start on High and crawl until the step-down catches it.
- In headless Chromium on software GL the first WebGL context is lost and restored once just after
  the page loads, which leaves "object does not belong to this context" warnings in
  `tools/smoke.py` output. The build before the visual pass does the same.
- **Sound has never been heard.** `src/audio.js` was written blind; volumes and pitches are guesses.
- Only Chromium was tried. Firefox and Safari are untested (pointer lock, `navigator.keyboard`,
  `localStorage` under `file://` all differ).

## 1. Balance is guesswork

All numbers come from bot runs. What the bots showed, so you have a baseline:

- The `fight` bot (walks into gems, leans away from enemies, dashes when crowded) with a 125 HP
  character (Rook, since removed) reaches level 24 and dies around 5:40 on stage 1. With an 85 HP character it dies near
  2:50. A bot that just walks in a circle dies faster. Real players dodge better, but stage 1 may
  still be too hard, or far too easy for someone who can chain movement.
- Boss fight: summoned at 5:00 the stage 1 boss has about 5100 HP, and that bot (given extra
  health so it survives) takes 26 to 47 HP per second off it, so two to three minutes. The bot
  circles at 12 m where melee weapons seldom reach, so a person should be much faster, but this is
  the only measurement there is. Boss base HP is 3400 / 9000 / 20000 (`BOSSES` in `enemies.js`).
- XP pace: about level 11 at 2 minutes, level 23 at 5 minutes.

**The one report from a person so far: "it can be easy to get a good run going and be
unkillable."** What the code showed, and what was changed for it (all in `src/config.js`):

- Enemy damage grew in a straight line, 5.5% a minute, while enemy health grew with the square of
  the clock: under 2× damage at the end of stage 3 against builds whose armour, regeneration and
  lifesteal compound. `SCALING.DMG_SQ` adds a squared term (×2.8 at the same point, ×1.9 before).
- After any blow the hero could not be hit for 0.75 s, whatever was on top of them, so the size of
  the horde did not matter to survival at all. Now each blow turned away in that time shortens
  it, to a floor of 0.3 s (`HURT`). Twenty blows a second land about twice as often as before.
- Every stage, and every loop, started lower on the curve than the last one ended, while the build
  only ever grows. A stage now starts no lower than 60% of the minutes already played
  (`SCALING.CARRY`).
- On top of that the player picks a threat level, and can change it mid-run (`THREAT`).

What is not known about any of it:

- **Whether Standard is now right, too hard early, or still too easy late.** The first two changes
  apply to every run at every level, including the first minutes of a first run (a crowd of grubs
  around a new player now hits faster). The bot baselines below were measured before them and
  were not measured again. If early runs got too hard, lower `HURT.PILE_ON` or raise
  `HURT.FLOOR` first; `PILE_ON: 0` switches the pile-on off.
- **Whether the top levels can be survived at all, or still cannot kill a strong build.** The
  level multiplies health and damage and also runs the clock faster, and those compound: at the
  end of a ten minute stage 3 on Nightmare an ordinary enemy has roughly 45× its base health and
  8.5× its base damage, against about 11× and 2.8× on Standard. A brute's touch is then about 190
  damage before armour. Nobody has seen that fight.
- **More enemies means more XP.** The numbers multiplier (and the faster clock, which also raises
  the XP bonus per gem) feeds the hero's level, which is the thing the level was meant to
  outpace. It is kept small (×1.3 at most) for that reason and because of the 380 enemy cap,
  which the top levels reach minutes earlier: frame rate there is unmeasured.
- **Enemy speed is flat over time.** Only the threat level changes it (×1.15 at most), so the
  suspect below, a fast player who is never touched, is untouched by all of this except through
  ranged shots and lancers hitting harder.
- **Shard pay per level is a guess** (×0.75 to ×2), and since a higher level also brings more
  kills, levels and time-per-shard differences, the true pay gap is wider than the multiplier.
- A change of level mid-run does not touch what is on the field, the boss included. Lowering the
  level in a bad moment therefore helps only after the current crowd is dead.
- In co-op the two games agree on the level but each runs its own director; `COOP.HP` and
  `COOP.SPAWN` multiply with it. Untried, like the rest of co-op.
- The 1v1 modes got the steeper damage curve and the pile-on too (not the levels). A Horde War
  will end sooner than before; by how much is unknown.

Specific suspects:

- **A fast player may trivialise everything.** Enemies top out near 8.6 m/s (wisps); a bunny
  hopping player holds 18+. Mitigations are in `Director.spawnPoint` (spawn ahead), the straggler
  speed-up and the recycle distance in `Enemies.update`, but nobody has checked whether a skilled
  player can simply never be touched. If so, the fix is probably more ranged and flying pressure
  and bosses, not slower movement.
- `xpForLevel` in `data.js`, enemy `hp`/`dmg` in `ENEMY_TYPES`, `Director.scale()` and
  `Director.update()` rates, `BOSSES[].hp`, `ITEM_PRICES`, chest cost growth (`chestCost`), rarity
  weights: all first guesses.
- Weapon levels and tome levels have no cap. Cooldown has a 0.06 s floor and flames/mines are
  capped in number, but damage scales without limit; endless runs will break the curve.
- **Shards and the Workshop** (`src/meta.js`). `shardsFor` paid 55 for an eight minute death
  on stage 1 and 296 for the one win measured (a bot with boosted health and damage, ten minutes);
  upgrades cost 15 to 50 for a first level (300 for the revive) and 55% more each level; the
  locked hero, Dusty, costs 120. Every upgrade together is 5,040 shards, 5,160 with him. All
  guesses. A full Workshop is +40 HP, +20% damage, +15% attack speed, +15% armour and a revive,
  on top of a game whose base difficulty was never measured with a person, so it may make runs
  trivial or make the first runs feel like a grind toward a required power level.
- **Evolutions** (`EVOLUTIONS` in `weapons.js`). The multipliers (mostly +20% to +35% damage plus
  a new behaviour) were not compared with each other. In the 45 s bot runs the evolved weapons
  dealt very different amounts, but those runs mixed four weapons at a time and say little.
  Suspects: Corona burns for 2% of max HP per tick, which scales with the Workshop and Vitality
  with no cap; Galebow pierces everything.
- **Abilities** (`src/abilities.js`). Cooldowns of 12 to 22 s (Anchor Line's 1.5 s aside) and damage that grows with hero
  level are first guesses, not weighed against each other in play. Overdrive deals no
  damage by design, so its worth cannot be read from a number at all.
- **Shank and Jinwoo** (`data.js`, `weapons.js`, `abilities.js`, `playermodel.js`) have never been
  played or seen in a browser. The node checks prove what their weapons and abilities hit; the
  models were judged from `tools/modelshots.mjs` sheets, standing still. Nothing was watched in
  motion: the shotgun's tracers, the tilted slashes of the cross-slash (`FX.slash`'s new `tilt`),
  the jacket and coat swinging from the tail joint, the soldiers rising. Shank's left arm is
  pinned up on his jacket in every state (`SLUNG` in `playermodel.js`), so he mantles, slides and
  wall-slides one-handed, which nobody has looked at. Every number is a first
  guess: Heavy Blast 28 damage every 1.4 s over 8 m, falling to 35% at the end of its reach;
  Shadow Fang two cuts of 6 every 0.5 s over 3 m; Sticken 'Em six shanks of 20 + 3 a level with
  four ricochets each on 14 s; Arise five soldiers cutting for 7 + 1.3 a level every 0.55 s for
  10 s on 22 s. Both abilities add the run's extra projectiles to their count.
- **Megumi** (`data.js`, `weapons.js`, `abilities.js`, `fx.js`, `gear.js`, `playermodel.js`) has
  never been played or seen in a browser, and `tools/features.py` has not been run with him. The
  node checks prove what Divine Dogs and Ten Shadows hit, and that his hands meet in front of his
  chest standing, running and in the air and come apart to slide and climb. The figure, the
  wolves, the ox and the owl were judged from `tools/modelshots.mjs` sheets, the figure posed
  standing, running and sliding; nothing was watched in motion: the wolves leaping and sinking,
  the pools of shadow (dark `zsoft` discs, which nothing else draws dark), the beasts' gallop, the
  shadow dripping from his hands, the arms blending into and out of the sign. Every number is a
  first guess: Divine Dogs two bites of 14 every 1.05 s within 6 m (Moonless Pack adds half
  again to everything within 2.4 m of the one bitten); Ten Shadows five beasts of 30 + 4 a level
  at 24 m/s over 26 m on 18 s; his ability recharge starting at 90% and falling 0.8% a level, so
  about 59% at level 40. Ten Shadows adds the run's extra projectiles to its count, as Shank's and
  Jinwoo's do.
- **Megumi's wolves and beasts** go through structures, as the shadow soldiers do, and follow only
  the ground under them; the owl flies its charge at head height but strikes what the others
  strike. They are not sent to a co-op partner, who sees the damage numbers and nothing else. His
  hands stay in the sign through dashes and slams, which nobody has looked at.
- **Scrawl** (`data.js`, `weapons.js`, `abilities.js`, `fx.js`, `gear.js`, `icons.js`,
  `playermodel.js`) has never been played or seen in a browser, and neither `tools/features.py`
  nor `tools/modelshots.mjs` has been run with him: **nobody has looked at the figure, the crayon
  lines or the fight cloud at all**. The node checks prove what Wax Scrawl and Fight Cloud hit,
  that the crayon is in his right fist with its tip forward, that his arms are thin, and that he
  stays inside the triangle budget wearing four heavy weapons (2,824, when the budget was 3,000;
  it is now 10,000). Untested by eye: whether the rule lines, margin and doodled star sit on the
  chest's surface or sink into it, whether the scribbled hair reads as hair, the paper strip
  flapping behind him, the lines drawing themselves out (75 m/s) and thinning away, and the
  cloud's puffs, flailing limbs (a new set every 0.12 s) and whirling motion lines. Every number
  is a first guess: Wax Scrawl a line of 15 every 0.9 s at the nearest enemy within 10 m, cutting
  what is within 0.6 m of it, and running 2.5 m past the enemy; Masterstroke's tangle 60% to
  everything within 2.2 m of the line's end, which usually catches the enemy aimed at a second
  time; Fight Cloud 7 + 1.1 a level every 0.2 s for 4 s to everything within 2.4 m, tumbling at
  7 m/s after the nearest enemy within 18 m, on 20 s. Extra projectiles make the cloud 15% bigger
  each rather than adding clouds, which no other ability does. His bonuses are 15% more XP and 1%
  more luck a level, so the luck reaches about 39% at level 40.
- **Scrawl's lines and cloud** go through structures and follow only the ground under them; the
  lines run at the height of the enemy aimed at. They are not sent to a co-op partner, who sees the
  damage numbers and nothing else. Every blow of the cloud drags its enemy toward the middle,
  which nobody has watched against a boss or a lancer's charge.
- **Kai Frost** (`data.js`, `weapons.js`, `abilities.js`, `fx.js`, `gear.js`, `icons.js`,
  `playermodel.js`, two hooks in `main.js`) has never been played or seen in a browser, and
  `tools/features.py` has not been run with him. The node checks prove what Riptide and Cold Snap
  hit, that the ice speeds him up only on it, and that his board is under his right arm with his
  hand at its rail standing, running and climbing, and flat under his feet with him side-on to it
  on the ice and down a slope he surfs. The figure, the board both ways, the wave and the ice
  crystals were judged from `tools/modelshots.mjs` sheets; nothing was watched in motion: the
  wave rising, rolling and crashing, the spray, the ice decal (a new ground pattern, `zice`, whose
  shader has not been compiled in a browser), the frozen crests, the hop onto and off the board,
  and how the camera feels with him turned side-on. The wave was cut to 960 triangles to fit the
  batch's 1,000 budget, at a small cost to the sharpness of its lip. Every number is a first guess:
  Riptide a wave of 15 every 1.35 s at the nearest enemy within 14 m, 2.5 m wide, rolling 14 m at
  21 m/s with a knockback of 9 (Rogue Wave 60% farther and a half slow for 2 s); Cold Snap's own
  wave 18 + 3 a level over 18 m, the ice biting 5 + 0.9 a level every 0.4 s for 6 s with a half
  slow, and on it 35% more speed and 70% less slide friction, on 16 s. His bonuses are 20% more
  knockback and 1% less slide friction a level, so about 61% of the usual at level 40, and none at
  all above 17.5 m/s (`freeSlide`). His soft speed cap starts at 17.6 m/s instead of 14
  (`dragStart`), on the ground and in the air, so on the flat a slide over 17.5 eases back toward
  17.6 and never ends until he stands up, turns uphill or hits something. Up a hill his slides feel
  half the slope's pull back (`uphill`; only the part against the way he is going, so a slope still
  turns him downhill as it does anyone), and down one all of it, so rolling ground speeds him up
  until the soft cap holds him; from the same speed he slides almost twice as high up a slope. It
  applies to slides on walkable ground only: surfing a slope too steep to stand on still pulls him
  back as hard as anyone. With all three, the movement fuzz (16 maps, 80 simulated minutes) stays
  clean with a top speed of 39.1 m/s, against 27 for everyone else. A slide on his ice above 17.5 m/s lays more ice under him (straight stretches up
  to 12 m that overlap by about 2 m at each turn, so two see-through decals lie over each other
  there; how that seam looks has not been seen) and holds all of it from melting, its bite
  included, for as long as he keeps the speed, which on the flat can be indefinitely. Both were
  asked for knowing that. At most 40 trails are kept, so
  a long ride drops the oldest ice at once rather than melting it. Only the stretches he lays slope
  with the ground; the crystals on the older trails stay level.
- **Kai's waves and ice** go through structures and follow only the ground under them; the ice is
  a flat strip from where each wave started to where it broke, so over a roof it floats. The ice
  speeds him up in the air up to 2.5 m over it as well, so a bunny hop along it keeps the bonus.
  None of it is sent to a co-op partner, who sees the damage numbers and nothing else. A partner
  or rival drawn as Kai rides his board down slopes he surfs and above 17.5 m/s (the figure works
  that out from the speed it is sent) but never on his ice: whether he is on it is not sent.
- **Snik & Tusk** (`data.js`, `venom.js`, `weapons.js`, `abilities.js`, `combat.js`, `fx.js`,
  `gear.js`, `icons.js`, `skins.js`, `tusk.js`, `gore.js`, `playermodel.js`, and hooks in `main.js` for the launch and the charge) have never
  been played or seen in a browser, and `tools/features.py` has not been run with them. The node
  checks prove what Spit Darts and Hog Launch hit and poison, that the boar stands on all four
  hooves, swings all four legs at a run and faces the way he goes, and that Snik stays in the
  saddle with both fists on the blowpipe at his lips, standing, running and up in the air. The
  figure, both looks, the trot and gallop, the skid, the leap, the buck and Snik in the air were
  judged from `tools/modelshots.mjs` sheets (with a temporary copy that posed him); nothing was
  watched moving at speed in the game, nor from the chase camera, nor with the dart (a new
  projectile mesh, `dart`) flying. They are the one hero with a triangle budget of their own:
  about 6,000 bare and 7,600 wearing four heavy weapons, of the 50,000 they were given against
  everyone else's 10,000 (3,000 when they were made), as two figures in one. Every number is a
  first guess: Spit Darts three darts of 5 every 1.2 s at the nearest enemies within 16 m, each dose 35% of the dart every
  0.5 s for 3 s, at most four doses in one enemy (Blightspitter, on the Tome of Curses, 30% more
  and a 2.6 m cloud of poison from anything that dies with it); Hog Launch 3.8 m up for 3 s
  (longer with duration), 12 darts of 6 + 0.6 a level every 0.25 s at the least-poisoned enemies
  within 13 m, each a dose of 3 + 0.35 a level every 0.5 s for 3 s, and a crash of 18 + 3 a level
  over 3.5 m with a knockback of 10, on 18 s. Their bonuses are 120 HP, 8 thorns, a gore of 20 and
  1% more duration a level, which stretches the poison and the time in the air.
- **Tusk's charge** (`gore.js`): faster than 14 m/s the boar gores whatever is in a 1.2 m lane just
  ahead of him, 20 at 14 m/s and more the faster he goes, growing with his level as thorns do, once
  an enemy a pass, throwing it aside and dazing it for half a second. It passes its node checks
  (`tests/gore.test.mjs`, and the glow on the tusks in `tests/art.test.mjs`) and has never been
  seen or felt: the head going down, the glowing tusks and their sparks, and whether 14 m/s comes
  too easily or too seldom are all unknown. Every number is a first guess (`GORE`).
- **Snik's darts and poison** go through nothing that a shot would not: the rain is lobbed up to
  about 10 m, above the top of the screen, and comes down steeply, so a roof can catch it. Poison is kept by the weapon or ability that dealt it, not on
  the enemy, so two sources' doses stack separately; the green bubbles are its only sign on the
  enemy. While the poison of a Hog Launch is still working after he lands, the ability shows as
  in use. A co-op partner sees the damage numbers and nothing else, and a partner or rival drawn
  as Snik never leaves the saddle: how high he is is not sent. Tusk is drawn bigger than the
  hero's collision, which is the same as everyone's.
- **Aaron Hunter** (`config.js` TETHER, `player.js`, `world.js` and `ring.js` (`ray`),
  `abilities.js`, `weapons.js`, `data.js`, `playermodel.js`, `gear.js`, `skins.js`, `fx.js`,
  `icons.js`, `audio.js`, `ui.js`, `index.html`) has never been played or seen in a browser, and
  no Python tool has been run with him. **The anchor line has never been felt with a mouse**: how
  it aims, how hard it yanks and winds (11 m/s, down to 3 m), how the swing carries, how the steam
  burst and jet steer, and whether 28 m/s on the line is too fast for the chase camera. The node
  checks (`tests/anchor.test.mjs`) prove the rope only pulls, holds its length, takes in its own
  slack, winds in, swings and dies away; that Dash vents steam on it and dashes off it; that the anchor bites where the
  crosshair's line of sight meets a wall, roof or the ground (on a ring too, and on the ledge the
  ring draws past its edge rather than the rim it collides with), comes back from the open sky,
  is let go of by a second press whatever the cooldown, and comes off for a new stage, a teleport
  or going down; that the steam pays and refills as it should, and that Twin Blades cut twice as
  hard at 20 m/s. The figure, the Steamwright skin and the poses (with a `swing` pose added to the
  photo tool) were judged from `tools/photo.mjs` pictures only. The line and the anchor (new batch
  models, `cable` and `anchor`), the steam bar and the hiss have not been seen or heard. Every
  number is a first guess: Twin Blades 8 a cut, two at a time every 0.7 s, up to twice as hard and
  a third farther between 7 and 20 m/s (Whirlwind, on the Tome of Wards: 25% heavier, 10% wider,
  a full turn above 12 m/s); Anchor Line a 1.5 s cooldown, 60 m of reach, 14 + 2.2 a level to
  whatever the anchor passes, and fly-by cuts of 8 + 1.4 a level (up to twice that with speed)
  above 10 m/s on the line; a tank of 100 steam, 10 a shot, 15 a burst, 32 a second of jet,
  refilled at 7 a second off the line and 1.5 a kill. His bonuses are 20% better air control and
  0.04% more damage per m/s over 8 for every level.
- **Aaron's line** is straight and goes through anything between him and the anchor: it never
  wraps round a corner, and the anchor holds even if the line would cross a wall. The anchor bites
  boxes and the ground, never an enemy, a tree's crown or a prop that is not a box. A co-op
  partner or rival drawn as Aaron is shown without his line, and in the air rather than swinging.
  The bot in `tools/hero.mjs sim` presses the ability whenever it is ready, so half its uses are
  letting go, and it never steers a swing or vents steam on purpose.
- **Coil** (`config.js` STILTS, `player.js` (`stilts`), `stomp.js`, `enemies.js`, `abilities.js`,
  `weapons.js`, `data.js`, `playermodel.js`, `gear.js`, `skins.js`, `fx.js`, `icons.js`) has never
  been played or seen in a browser, and no Python tool has been run with her. **Nothing about the
  stilts has been felt with a mouse**: whether a forced low bounce off the ground is fun or
  maddening, whether aiming a landing on a head works from the chase camera (the window is
  generous: 0.45 m past an enemy's edge, 0.2 m over its top to 0.3 m under), and whether planting
  to wind a launch fits a horde game. The bot in `tools/hero.mjs sim` holds jump and never aims a
  landing, so it stomps about once a second at best and tells nothing about them; her stomps,
  chains and launches are checked by scripted runs instead (`tests/stilts.test.mjs`). Flyers
  hunting her hover just under her feet (STILTS.UNDER) so that wisps and shades are the ladder the
  design asks for; that also means they can rarely touch her from below. Every number is a first
  guess: a bounce of 4.4 m/s off the ground after 0.08 s of contact, a launch of 7.7 to 17 m/s
  wound over 1 s, a stomp of 16 at 9 m/s of fall (0.6 to 3.5 times that), +8% a level, bounces of
  3.5 + 3.5 m/s a metre of the enemy's height, +4% a stomp of the chain, up to 20 m/s; stacks of
  +6% damage, up to 10; a bloat 40% of its blast and 22 m/s; Trampoline 16 s, 3 m, 8 s, enemies
  thrown at 12 m/s and her at 14. Juggling Clubs 13 a club every 1.25 s, two bounces (three from
  the air); Golden Encore, on the Tome of Greed. Her figure, the Midnight Trapeze skin, the springs
  giving and the flip on a launch were judged from `tools/photo.mjs` pictures only; the clubs, the
  trampoline and the fire hoop (new batch models) have not been seen.
- **Hush** (`config.js` NATTER, `natter.js`, `player.js` (`swapTo`), `main.js`, `enemies.js`,
  `combat.js`, `abilities.js`, `weapons.js`, `data.js`, `playermodel.js`, `gear.js`, `skins.js`,
  `fx.js`, `icons.js`) has never been played or seen in a browser. **The throw and the swap have
  never been felt**: whether 12 m on the flat is the right throw, whether swapping into the middle
  of what was hunting him is a fair trap, and whether the camera copes with a 24 m swap at speed.
  Natter takes hits with the hero's own grace rule (config.js HURT), so a crowd breaks him in a
  few seconds early on and sooner late; whether Punchline (12 s) can be landed before he breaks is
  untested in play. A boss ignores him. Natter is not sent to a co-op partner or rival: they see
  him on her arm whatever he is doing, and the partner's own enemies do not hunt him. Sonic Boom
  and Phase Cloak never trigger for her, as she never dashes, and are still offered. The bot
  throws and swaps at random, so it swaps into crowds and kites slower than anyone (no dash: top
  speed 11.6 m/s); it is no measure of her (`tests/natter.test.mjs` checks the mechanics instead).
  Every number is a first guess: Natter 35% of her max HP, mending 5% a second on her arm, 8 s to
  mend once broken, 10 m of heckle, 40 m of swap; Wisecrack 14 a bubble every 1.35 s and five
  letters of 55% each; Running Gag on the Tome of Mending (the design asked for the Tome of Wards,
  which Twin Blades already evolves with); Punchline 34 + 5.5 a level and 2 s of laughter. Her
  figure, the Opening Night skin and Natter were judged from `tools/photo.mjs` pictures only;
  Natter in flight, the bubble and its letters have not been seen.
- **Heavy Blast aims itself** at the nearest enemy, like the Cleaver, and not where the hero
  faces; the figure does not turn to the shot, so a blast can leave over his shoulder.
- **Shadow soldiers** walk through structures as the horde does, follow only the ground under
  them, and reach flying enemies from below. They are not sent to a co-op partner, who sees the
  damage numbers and nothing else. A soldier more than 34 m from the hero is moved to him. Kills
  from the sweep after a boss count as places to rise from.
- **Lancers and elite modifiers** (`enemies.js`). Charge speed 27 m/s, 0.8 s wind-up, 1.8× damage
  on a charge hit; warded elites take 60% less damage above half health; volatile ones leave a
  blast; splitting ones leave five small enemies. Modifiers start after 2.5 minutes. None tuned.
- Evasion and thorns now have a tome each (Shadow, Barbs) and items. Evasion uses `e / (1 + e)`, so it cannot reach 100%, but nobody checked how strong a
  stacked evasion build is.
- Sprint (`MOVE.SPRINT_*`) only builds with no enemy within 11 m, so in practice it almost never
  applies.
- **The shrine circuit is untuned and unplayed** (`RALLY` in `objects.js`). Par is the straight
  line between two shrines at 14 m/s plus one second. It knows nothing of what stands on that
  line: a tower, a crater wall or a climb costs the same clock as open ground. A hero who only
  runs (7 to 8.6 m/s) never makes a leg; whether 14 is right for one who slides and hops is a
  guess. The clock runs to the nearest shrine still lit (on a Halo World ring, the next one round
  the way the hero is going: the side of the start line they are on, counted in laps), so the last
  legs of a stage are the long ones, a shrine skipped on a ring is most of a lap away, and reaching
  a different shrine first restarts the chain. The reward (0.45 luck
  a leg, and a rarity floor that reaches epic on the fifth leg) has not been weighed against a
  tome level. **The clock on the HUD, the pillar on the next shrine and its minimap pin have not
  been drawn by a browser.**
- **The rally hoop has been judged only from the node rasteriser** (`tools/modelshots.mjs props`),
  which shows its shape and not its glow. How bright it is in play, whether the skin of light
  across the next hoop and its halo read as a clock, and the sparks when one is taken have not
  been drawn by a browser. The hoop is for the eye only: what counts as through it is still a
  4.2 m circle on the ground and 6 m of height (`RALLY.REACH`), so a hero heading for the middle
  takes it about a hoop's radius before crossing its plane, and one running close past its edge
  takes it too.

## 2. Movement: where it differs from Deadlock and Source

The request was Deadlock/Source movement, "all of it". The core is in and tested: Source ground
and air acceleration, air strafing, bunny hopping, ground dash, air dash, dash jump with the timing
window, down dash, air jump, wall jump, wall slide, slide with slope gain and late friction, slide
hop, mantle, mantle glide. These are **not** there or are knowingly different:

| Item | State | Where |
|---|---|---|
| Heavy melee, melee jump, heavy melee cancel, parry | Missing. The game has no manual attack at all. | new |
| Ziplines, ropes, vents | Missing. Bounce pads exist instead (`World.pads`, `PlayerController.checkPads`). | new |
| Corner boost, edge boost, fast climb | Missing. All walls are axis-aligned boxes with vertical faces, so there is no tilted edge normal to exploit. | `world.js` collision |
| Crouch storage | Missing. Slide storage (hold crouch in the air, slide on landing) works. | `updateCrouch` |
| Dash jump discards momentum in Deadlock | Here a dash and a dash jump keep your speed if you were already faster. Friendlier, less faithful. | `tryDash`, `handleJump` |
| Dash jump early press | Deadlock locks you out. Here a press up to 0.1 s early is buffered (`DASH_JUMP_EARLY`); earlier still locks out. | `handleJump` |
| Wall jump fatigue | Deadlock: any wall jump within 1.25 s is weakened. Here: only when re-using the same wall, so zig-zag chimney climbs stay strong. | `wallJump` |
| Wall jump momentum and height | Deadlock sets a new velocity: mostly up when you push toward the wall, mostly out when you push away. Here you keep the speed you carry along the wall and the push off it is added. Steering back along the wall brakes you rather than turning you round. Both jumps go 30% higher (`WALL_UP_VY`, `WALL_OUT_VY`). | `wallJump` |
| Wall slide fall cap | Deadlock 600 hu/s (15.2 m/s). Here 7.5 m/s. | `WALL_SLIDE_FALL` |
| Mantle height | Deadlock up to 4 m. Here 2.5 m. Boxes only, never terrain cliffs. Cannot be cancelled. Only triggers while airborne. | `tryMantle` |
| Superglide | Present, but the 0.12 s window and speeds are invented. | `stepMantle` |
| Air jump | Steers velocity toward input and never loses speed: the part along the input is raised to run speed, then the old speed is restored. Not Deadlock behaviour as far as the sources say. | `handleJump` |
| Slide friction | Every slide friction value is halved (`SLIDE_DRAG` 0.5), so slides carry about twice as far as Deadlock's. | `slidePhysics` |
| Air control | Deadlock has two regimes split at 450 hu/s with unpublished convar values. The 0.55 scale above that speed is a guess. | `airMove` |
| Low-speed air assist | Not Source: below run speed you get extra steering so standing jumps are controllable. | `airMove` |
| Soft speed cap | Not Source: quadratic drag above 14 m/s (`DRAG_START`, `DRAG_K`). Settles near 32 m/s on a 20° slope. | `step` |
| Stamina regen | 3.5 s per bar instead of 4.5 s. | `STAMINA_REGEN` |
| Tick rate | Physics is fixed at 120 Hz. Air-strafe gain depends on tick rate, so this differs from Deadlock's. | `GAME.TICK` |
| Per-hero differences | Few: Zip has a fourth stamina bar, Aaron steers 20% better in the air and has the anchor line (`TETHER`), and Kai's slides follow rules of their own (section 4). Deadlock heroes differ in dash speed, stamina, move speed. | `config.js`, `data.js` |
| Slide threshold | `SLIDE_SLOPE_NY` (about 5.7°) counts most of the rolling terrain as "a ramp", so crouch starts a slide almost anywhere, even from a standstill. May feel wrong; raise the angle or require downhill motion. | `updateCrouch` |
| Slide generic late friction | 1.6 is a guess; only the post-dash (3.19) and post-dash-jump (0.69) values are sourced. | `config.js` |

Things that are implemented but have thin or no test coverage: coyote dash jump (leaving a ledge
mid-dash), superglide, surfing on steep terrain, wall jumps off steep terrain, ceilings while
crouched, trimping off kicker ramps. The fuzz run exercises them without checking outcomes.

## 3. World and collision limits

- **Boxes are axis-aligned only.** No rotated walls, no solid ramps, no curved or sloped surf
  ramps, no moving platforms. Slopes exist only in the heightfield. (`world.js`)
- **Kicker ramps are coarse.** They are stamped into a 2.5 m grid (`stampKicker`), so the wedge
  and its drop-off are a few triangles. Launch behaviour off them has never been felt by a person.
- **Purpose-built surf is absent.** Steep terrain (normal.y < 0.7) surfs correctly, but maps only
  have it on the crater rim and kicker faces.
- Step-up is 0.5 m. No ladder, no ledge grab below mantle height other than that step.
- Structures are placed by rejection sampling on flattened discs; the generator does not check
  that a chest on top of an alley or tower is actually reachable with base stats. Alleys are 8 to
  10.5 m tall; the chimney test reaches 8.2 m with wall jumps alone, so the tallest may need an
  air jump plus a mantle. Probably fine, not proven.
- The three stages share one generator and one set of structures; only palette, hill count, tree
  count and terrain amplitude change (`THEMES`).
- Camera (`ChaseCamera` in `scene.js`): collision is a 10-step march that shortens the boom. It can
  clip through thin walls and lintels, has no vertical smoothing on step-ups or mantles, and gets
  very close in alleys. No first-person option, no shoulder swap, no zoom.

## 4. Megabonk features missing or thinned out

- **Content volume:** 9 characters, 19 weapons (each with one evolution), 21 tomes, 31 items,
  8 enemy types, 3 bosses. Megabonk has roughly 20 characters and 29 weapons.
- **Meta-progression is thin.** There are shards, 16 Workshop upgrades and one hero to unlock
  (`src/meta.js`). There are no quests, no weapon or item unlocks (every weapon, tome and item is
  in the pool from the first run), nothing to earn by beating a threat level beyond its shards
  (no record of the highest one won, no unlock tied to it), no leaderboard, and banish works only
  inside a run. The save has no version number or migration beyond `normalizeMeta` dropping what
  it does not recognise.
- **Characters** differ by starting weapon, a few base stats, per-level growth and one active
  ability. Dusty wears Zip's body under a new head (`BODY` in
  `playermodel.js`); Shank, Jinwoo, Megumi, Scrawl, Kai and Aaron have bodies of their own, and
  Snik rides a boar of his own (`tusk.js`). Movement is the same for all nine except for Zip's
  fourth stamina bar, Aaron's anchor line and 20% better air control, and Kai: his ice speeds him
  up while he is on it and his slides
  lose nothing to friction above 17.5 m/s, his soft speed cap starts at 17.6 m/s instead of 14, and
  a hill pulls his slides back half as hard going up it.
- **Weapons** have one evolution each and no other synergies. Evolved weapons keep levelling with
  the same upgrade table as before. The weapon's icon does not change when it evolves; the slot
  gets a gold border.
- **Shrines:** magnet, greed, challenge and the idol (free item) exist. The charge shrine is
  there in place (and is still called `charge` in the code) but is no longer stood in: it is a
  rally, a hoop run through and raced to the next. The golden charge shrine, the
  boss-duplicating shrine and the hidden-boss statue do not exist.
- **Chests:** paid chests give one random item with no preview. Free chests (boss, challenge
  shrine, tower tops) offer one of three.
- **One peddler per map**, three items. New stock costs gold (12, then 24, then 36, times the
  stage tier), with no limit on how often.
- **Bosses** share one rig and one attack pool (slam rings, orb barrage, charge, meteor circles,
  leap). They differ by colour, stats and which attacks they use. They ignore structures entirely
  (walk through boxes) and only follow terrain height.
- **Final swarm** is one enemy type (shades) plus wisps, scaling with time. No six-minute reward.
- **No stage-specific hazards or mechanics.**

## 5. Enemies and combat: known rough spots

- AI is "walk at the player" with same-cell separation (`Enemies.update`). No pathfinding. Enemies
  bunch at hash-cell borders and large ones overlap.
- Enemies climb structures by rising at 6 m/s while pressed against a wall. It works (towers are
  not safe spots) but looks like levitation, and nothing stops them rising through the underside
  of an arch lintel or alley bridge: enemies have no ceiling check.
- Flyers skip wall collision and are snapped up to `surfaceAt + 1.1`, so a wisp crossing a tower
  pops vertically in one frame.
- Enemies left 62 m behind are teleported to a new spawn point, which can be in view. Spawn points
  are 22 to 56 m out with no line-of-sight or on-screen test.
- Boss shockwave rings only test "feet within 0.9 m of the terrain" (`Zones.update`, type
  `shock`). Standing on any structure dodges them for free.
- Free chests from bosses and challenge shrines are placed at a fixed offset and can land inside a
  structure.
- The item hooks (`dashDamage`, `landShock`, `wallNova`, `slideWake`, `hopStacks`, `dashPhase`,
  `revive`) ran in soak tests without errors, but none has a dedicated test or tuned numbers.
- **Lancers** stalk at 8 to 13 m and charge in a straight line fixed 0.28 s before they go. The
  charge uses the same wall handling as walking, so a lancer that charges into a structure climbs
  it like everything else. The lane marker is flat discs along the ground and may be hard to see
  on slopes or in a crowd. On the practice course nothing charges, so there is nowhere to learn it.
- **Volatile elites** blast where they die after a short telegraph, including when your own
  weapons kill them on top of you. Whether that reads as fair has not been seen in motion.
- Weapons, enemies and pickups still have no unit tests. `tools/features.py` exercises them in the
  browser and checks outcomes loosely (damage above zero, no console errors).

## 6. Presentation

- **Art is primitives.** Boxes, cones and icosahedra with vertex colours, shaded with one shared
  noise texture. No painted textures, no skeletal animation. The hero is a jointed figure posed in
  code; enemy parts (legs, tails, heads) swing on a sine in the vertex shader, which is cheap
  but is not a walk cycle.
- **The visual pass was judged from still frames only.** Wind, clouds, bloom flicker, the
  screen-door fade on things close to the lens, and the camera in motion have not been watched.
- Minimal graphics draws about 0.3 megapixels and scales it up, with no grass, no shadows and a
  plain ground shader. It is a fallback for software rendering, not a look anyone tuned.
- The screen-door fade (`SEE_THROUGH` in `gfx.js`) is coarse at low render scales.
- **No music.** Sound effects are synthesised tones and noise bursts, never auditioned.
- Icons are inline SVG (`src/icons.js`). The `icon:` glyphs in `data.js` and `weapons.js` are now
  only the fallback for an id without a drawing.
- Damage numbers are drawn on a 2D overlay canvas every frame, capped at 90.
- The title screen picks its own camera spot on each map (`Game.findTitleSpot`). It was checked on
  one seed per stage; another seed could put a hill or a tree behind the hero.
- The onboarding is timed toasts in the first minutes (`TIPS` in `main.js`) plus the practice
  course. The course (`makePracticeWorld` in `world.js`) was laid out from numbers: a figure was
  walked through it in tests, but nobody has tried to clear the dash-jump gaps or the chimney by
  hand, so a station may be too easy, too hard or awkwardly spaced. It has no goals, timers or
  ghosts, and its only guidance is one toast per station.
- The title screen's hero list is a two-column grid of nine. The cards were made smaller (36 pixel
  badges, 17 pixel names) so that five rows take the height four did, by arithmetic: it has not
  been looked at in a browser, at 720 pixels of height or any other. An eleventh hero would need
  the layout revisited.
- The ability slot shows the remaining seconds over a darkened icon. There is no sound or flash
  when it comes back, only a brighter border.
- No gamepad, no touch. Keys are rebindable (`ACTIONS` in `input.js`, panel in `ui.js`), but key
  names follow US layout positions (the key labelled Z on a German keyboard shows as Y), there are
  no modifier chords, and one key cannot drive two actions.
- No colour-blind options; threat telegraphs rely on red.

## 7. Technical debt

- `game.js` is an unminified 2.4 MB bundle that includes all of three.js. Adding `--minify` to the
  build halves it (measured: 1.2 MB).
- Ctrl is a crouch key and Ctrl+W closes a browser tab. Solved only when the game is started from
  `play.cmd`, which opens it in a Chromium app window (`--app=`): there no key is reserved, and
  `isCloseChord` in `input.js` swallows Ctrl+W and Ctrl+F4. Checked with real key presses in
  Chrome on Windows; Edge shares the code but was not run. In a plain tab the browser never shows
  the page that key, so it is still only mitigated (C is the primary key, a `beforeunload` prompt,
  `navigator.keyboard.lock` in fullscreen). `play.cmd` is Windows only and looks for Chrome, then
  Edge, in their usual install folders.
- Chrome refuses pointer lock for about a second after Esc. The game shows a "click to resume"
  overlay (`Game.play`, state `wait`). Tested in headless Chromium only.
- The view snapped round now and then in Chrome on Windows. Pointer lock there keeps the hidden
  cursor in the window by jumping it back to the middle, and a move is sometimes measured across
  that jump. `Input.lock` now asks for raw mouse input (`unadjustedMovement`), which has no such
  jump, and asks again without it where the system has none. Not yet tried with a real mouse: the
  node checks prove only which lock is asked for. Raw input skips Windows' pointer speed and
  "Enhance pointer precision", so the same sensitivity can feel different from before. Where there
  is no raw input (Chrome on Linux, for one) nothing filters a jump out.
- `localStorage` may not persist under `file://` in some browsers; the game then silently plays
  without saving.
- `Game` in `main.js` is a 2100-line class doing run state, combat resolution, shops and the frame
  loop. Splitting out combat and progression would make it testable.
- Without float render targets `Post` draws straight to the canvas (`post.js`, `hdr` false): no
  bloom, grade or hurt edge. That path has never been run.
- The shaders are GLSL strings patched into three.js materials by text replacement (`patch` in
  `gfx.js`). A three.js upgrade that renames a shader chunk breaks them; `rep` warns in the
  console when a patch point is missing.
- No LOD: every tree, prop and enemy is drawn at full detail at any distance.
- The dev toolkit (`src/dev.js`) has fixed keys: backquote and F2 to F9. A player who binds
  backquote to a game action gets both; a browser that keeps an F key for itself (F6 and F7 in
  some) may still act on it outside fullscreen. Its cheats are remembered across reloads on
  purpose, which makes it possible to forget one is on: the corner tag is the only reminder.
  In noclip the chase camera still collides with walls, and enemies still chase and attack (pair
  it with god mode). The readout's "draw" time is the time to submit the frame, not the time the
  graphics card takes to draw it.
- `tools/*.py` write screenshots to `<temp dir>/megalock_shots` and assume Playwright with
  Chromium. They draw on the graphics card; `MEGALOCK_GL=software` switches them to Chromium's
  software renderer, which pegs every processor core for as long as the game is on screen.

## 8. Versus (1v1)

Two modes, Seed Race and Horde War (`src/versus.js`, `src/net.js`, the README says how they
play). Each player simulates their own stage and the two games exchange small messages.

**Unverified:**

- **The real connection between two computers.** `RtcLink` joins two browsers with a WebRTC data
  channel; the host gets a five letter code and the joiner types it in. On 2026-12-15 this ran
  once, outside the game: a bare page opened from disk (`file://`, as `play.cmd` opens the game)
  in headless Chrome hosted, joined its own code through the real brokers, linked in about two
  seconds, passed a message each way, and was told "No match found" for a code nobody was
  hosting. Both ends were on one machine, so nothing about two home routers was tested. The
  connect screen itself (the code box, the Copy button, the error notes) has not been seen. Try
  it between two computers before anything else here.
- **Two windows on one PC** (`LocalLink`, a `BroadcastChannel`). It passes in node. In Chrome the
  game is usually opened from disk (`file://`), and whether two such pages share a channel there
  is believed but not checked. `tools/versusflow.py` would show it.
- **Every screen and the ghost.** The linking screen, the lobby, the match panel under the stage
  name, the countdown, the result screen, the rival's see-through figure and its minimap diamond
  have not been seen. The panel may sit on top of something at some window size. The ghost is the
  hero model with its materials made half transparent (`Game.syncGhost`); whether it sorts
  properly against the ink outlines and the screen-door fade is unknown.
- **Pointer lock when a match starts.** The match starts from a network message, not from a
  click, on at least one side, so the browser may refuse to lock the mouse there. The game should
  then show its "click to resume" overlay with the countdown already running. Not seen.
- **A hidden page.** The clock does not stop in a match, so a timer steps the game four times a
  second while the page is hidden (`Game.backgroundStep`). Browsers slow timers in hidden pages,
  some to once a second, some further. Twelve seconds of silence forfeits (`SILENCE` in
  `versus.js`); a page hidden for long may hit that.

**Limits of the design:**

- **Other people's servers, and no relay.** Linking up leans on services this project does not
  run: three public MQTT brokers to meet through (`BROKERS` in `net.js`) and two public address
  servers (`ICE_SERVERS`). Any one broker is enough, but they are free test servers with no
  promise behind them, and they sit on ports 8084, 8884 and 8081, which some office and school
  networks block; with none reachable the game says it cannot reach the matchmaking service.
  There is no relay (TURN), so two players behind strict networks cannot connect at all, and the
  game can only say that a network is blocking direct connections.
- **A match code is not a password.** What passes through the brokers is each player's address,
  locked with a key made from the code by a slow hash. Five letters is about eight million
  codes, so someone recording a broker could work a code out with days of computing and read the
  two addresses. Anyone who learns the code while the host is still waiting can join in the
  friend's place. A host who waits a long time relies on the brokers keeping the connection; a
  dropped one is called again every three seconds, with nothing on screen to say so.
- **Two hosts given the same code** (one chance in eight million per pair) would both answer a
  joiner, who links to whichever answers first.
- **Nothing stops cheating.** Each game reports its own boss kill, its own death and its own
  attacks, and the other believes it. Fine between friends, useless for strangers or a ladder.
- **"The same cards" only holds while the two builds match.** Offers are rolled from the match
  seed, a fresh set of dice for the n-th offer of each kind, so both players get the same rolls.
  What a roll turns into depends on what is still in the pool: after different picks, or a banish
  or a reroll on one side, the offers part ways. The maps and the boss are always the same. Enemy
  spawns are not shared at all (they follow each player's position and use `Math.random`).
- **The ghost is a rough guide.** Ten updates a second, eased between, posed from the move state
  the other game reports (running, sliding, in the air). It has no weapons, shots or enemies
  around it, and the mantle and wall poses are approximations.
- **A race round can be won by stalling.** Dying gives the round away, so the safe play may be to
  hang back and let the rival take the risk at the boss. Only the final swarm at ten minutes
  forces the matter. Not seen in play; a shorter round clock would close it.
- **A two player match only.** No spectators, no reconnecting to a match after the link drops.
- Opening the match menu leaves your hero standing in the horde, since the clock cannot stop for
  one player. On purpose; it may still annoy.

**Balance, all guesses** (`WAR` and `attackWave` in `versus.js`): a charge costs 60 points plus
40 per minute and a kill is worth the enemy's XP (25 at most); speed and air multipliers of 1.5
and 2; packs of 3 to 8 lancers, 1 to 3 warded elites, 4 to 8 volatile elites; 2.5 seconds of
warning. Whether a Horde War ends in three minutes or thirty is unknown. Hero abilities and
weapons were balanced (loosely) for a solo run and some will be far better than others at
killing fast for the meter. With the Workshop off, heroes are weaker than a regular player is
used to, and stage two and three of a race were never fought at base stats.

## 9. Co-op

Two players in one stage (`src/coop.js`, the mirroring in `src/enemies.js`; the README says how
it plays and how the two games share a horde). It uses the lobby and the link of section 8, so
everything unverified there (the real connection, two windows from disk, pointer lock at the
start, a hidden page) is unverified here too.

**Unverified:**

- **All of it in a browser.** Nothing has been seen: the partner drawn solid, a downed hero lying
  flat (the whole model is tipped over, `lay` in `main.js`; it may sink into a slope or hang off
  an edge), the revive ring, the panel, the banners.
- **How mirrored enemies look in motion.** They are eased toward ten reports a second and run on
  at their last speed between. In the node checks they sit within about 0.6 m of the truth with
  no delay at all. With 50 to 150 ms of real delay they will trail, and may slide or snap; a
  mirrored enemy is put straight in place if a report moves it more than 15 m.
- **Being hit by what you cannot quite see.** A partner's enemy is solid and hurts to touch, and
  its shots are sent across when fired, so they arrive late by the delay and start from where the
  enemy was. Whether that reads as fair is unknown.
- **Load.** With both players together each game draws its own horde and the partner's. The
  director's cap is cut to 70% per player in co-op, so that is up to 140% of a solo horde on
  screen, against a frame budget sized for one. Not measured. Each enemy type also has a fixed
  number of draw slots (`cap` in `ENEMY_TYPES`, 60 for lancers); one over the limit is not drawn
  but is still there and still hurts, and two hordes reach the limit sooner than one. A report is
  at most 150 enemies of about 35 bytes, ten times a second: around 50 KB/s each way at worst,
  as JSON over the data channel. Not measured either, and nothing shrinks it on a slow link.
- **Messages lost or late.** The data channel is ordered and reliable, so in theory none are
  lost. A stall still delivers a burst of old reports; the code takes the newest position and
  never raises a mirrored enemy's health, and that is the whole defence.

**Limits of the design:**

- **An enemy belongs to one player for life.** It hunts whoever's game spawned it and never
  changes its mind, however close the other player stands. A downed hero's enemies crowd the
  body and stay there, which makes the revive harder than the number suggests; a boss is the
  exception and takes turns.
- **You do not see your partner fight.** Their shots, blades, orbs, zones and ability effects
  are not sent. Enemies near them flash and fall over. Their hero is posed from its move state
  as in section 8.
- **Pulls and pushes are local guesses.** A hit's knockback is sent with the hit. Anything that
  drags enemies moves only your own; a partner's enemy stays where its owner
  says it is.
- **A kill out of your sight pays you nothing** (beyond about 85 m, or past the 150 nearest).
  Splitting up is therefore worse for both players. On purpose, but untested as a rule.
- **Kill counts are per player and approximate.** A kill goes to whoever's game saw the health
  run out first; when both land the last hit in the same tenth of a second both may count it.
  A boss killed by the joiner's shot is counted as the host's.
- **Chests, shrines, the peddler, gold and cards are each player's own.** Both players can open
  "the same" chest. Simple, and it doubles the loot on a map balanced for one.
- **The boss belongs to the host's game.** If the host leaves, the joiner's game takes it over
  where it stands, mid-attack or not, with the health it last heard. If the joiner's game never
  saw the boss (out of range the whole fight), it still gets the portal and the reward.
- **Each player's stage clock is their own.** The final swarm at ten minutes starts on each game
  by its own count; a long pause-free hitch on one side would put them out of step.
- **Nothing stops cheating**, as in section 8: each game reports its own hits and the other
  believes them.
- **Two players only, and no rejoining.** A dropped link turns the run into a solo run for each
  player still there. It cannot be joined again.

**Balance, all guesses** (`COOP` in `config.js`): each player's director spawns at 70% of the
solo rate and cap, so 140% between two; enemies have 135% health and the boss 190%; a revive
takes three seconds within 3.5 m and gives 40% health and three seconds of safety; the portal
waits eight seconds. Two builds on one horde may flatten these at once, or a downed partner's
crowd may make every revive a second down. Nobody has tried.

## 10. Seeded runs

A solo run from a seed, scored, with the score passed on as a code (`src/seeded.js`; the README
says how it plays). It reuses what a Seed Race shares: maps and card dice.

**Unverified:**

- **Every screen.** The Seeded run screen, the score panel at the top left, the score box on the
  end screen and the fourth button in the title screen's second row have never been drawn by a
  browser. Their stylesheet was written blind. Things to look at first: whether the two rows of
  buttons on the title screen still fit their column; whether the score panel and the card tray
  collide in a short window (the versus panel sits in the same place and has the same doubt);
  whether the end screen, now two columns wide for a seeded run, still shows its buttons without
  scrolling at 1280 by 720.
- **Copy and Save as file from `file://`.** Copy falls back to selecting the code when the
  browser gives no clipboard, the way the match code does. Save as file uses a link with a
  `download` attribute on a blob; what an app window opened by `play.cmd` does with that (a
  prompt, a silent save to Downloads, nothing) was not tried.

**Known limits:**

- **The horde is not seeded.** Spawn places, enemy types, elite modifiers, gold and power-up
  drops and crits all use `Math.random` and depend on where the hero is and on the frame rate.
  Two players on one seed get the same maps and the same offers, not the same fight. Seeding the
  director would not change that: it is called a different number of times at 60 and 144 frames
  a second.
- **The offers match only while the builds do**, as in a Seed Race. The n-th roll of each kind
  uses the same dice, but the pool it picks from is what the run does not hold yet.
- **The score is untuned** (`SCORE` in `seeded.js`). Nobody has played for it. A full stage clock
  is worth 12,000, more than the boss itself, which may make rushing the gate the only way to
  play; and a run that plays on after the win scores without limit, so the best score on a seed
  belongs to whoever survives the loops longest.
- **A code can be forged.** The check at its end is a hash anybody can compute from the source.
  It is there for typing mistakes.
- **A code does not say what version of the game made it.** After a balance change the same seed
  is a different run, and old scores stay on the board beside new ones.
- **The Workshop is off and nothing was rebalanced for that.** A seeded run is the game as a new
  save plays it, which nobody has checked is winnable at the higher threat levels.
- A run restarted or left from the pause menu goes on the board with the score it had. That is
  how runs are banked everywhere else, but it means "Restart seed" counts as a run played.
- Names are capital letters and digits, ten at most, and two friends with the same name share
  one line on a board. There is no way to remove a rival's score or a board except by wiping the
  save, and no way to export a whole board.

## 10b. Halo World

Three stages on the inside of a ring (`src/ring.js`, `src/haloscene.js`, and the bend in
`src/gfx.js`; the README says how it plays). Physics runs on a flat strip whose ends meet, and the
shaders bend the picture into the ring.

**Verified:**

- `tests/halo.test.mjs` (93 checks): the map is the same a lap on and meets itself at the start
  line; collision with a box across the start line, and with a wall two laps round; a hero running
  over the start line without a jump; the sides of the strip as the edge; the horde raised on the
  strip; a lap raising the shrine (going either way), the boss landing past it, restart, the next
  ring and the way back to a crater title screen, all on the real `Game` methods; gems and
  chests followed round by lap; the rally chain running on round the ring the way the hero is
  going, either way, and never back; the bend and the culling on the CPU; and the ring's scene graph
  built in node.
- Drawn in headless Chromium on the graphics card at High: all three rings from ahead, overhead,
  the side and behind, after a lap with the shrine up, and the title screen after a run. No
  console errors, and a crater run is still drawn as before. A frame (simulation and drawing, no
  horde) took about 3.3 ms against 3.0 ms for a crater.

**Unverified:**

- **Nobody has played a lap.** The length (2.6 km, about five minutes at running speed) is a
  guess against the ten-minute stage clock, and so are the amounts of everything on a ring
  (`HALO.SCALE` and the counts in `RingWorld.generate`).
- **Minimal and Low graphics, a weak graphics card, and a full horde on the ring** were not tried.
  Each frame draws the whole ring's terrain and walls, and its props when they face the camera,
  which is more than a crater draws.

**Known limits:**

- **The light is flat.** Every part of the ring is lit as if it faced straight up, so the far side
  overhead is as bright as the ground underfoot, and the sun never goes behind the ring. Shadow
  maps cover only the stretch round the hero, as on a crater.
- **The ground's colour patterns meet with a seam at the start line.** It is hidden under the
  painted band and its packed earth, but shows in the rock of the rim there.
- **Only what is re-homed follows the hero round.** Dropped gems, gold and power-ups, chests,
  shrines and pots are moved by whole laps to stay with the hero. Other long-lived things (zones,
  Kai's ice) are not, which only matters if one lasts a whole lap.
- **The far side flickers a little.** At 840 m with a 0.1 m near plane, depth is only good to about
  half a metre, so small things on the far side can flicker against the ground.
- **Looking straight up is awkward.** As on a crater, the chase camera stops at 1.2 rad of pitch
  and dithers the hero out in front of the lens; there is no free look for admiring the view.
- **There is no outside.** Nothing past the walls is modelled, so the ring cannot be seen from
  beyond its edges.
- **Seeded runs still use craters.**

**Halo World in multiplayer** (the host picks Craters or Halo World in the lobby; `versus.js`
builds every map of the match as a ring, `coop.js` raises the shrine for both in co-op):

- *Verified:* `tests/versus.test.mjs` and `tests/coop.test.mjs`, on stand-in games joined in
  memory. Only the host picks the world, a change takes "ready" back and a new lobby starts on
  craters; both games build the same rings from the match seed. Two co-op heroes a whole lap apart
  by their own counts stand side by side on both screens, and one gets the other up there; the
  partner's enemies, a hit on one, its death and a blast circle all land on the right lap; the
  joiner's lap is sent to the host, whose game raises the shrine for both at the same spot (and
  never a second one); the joiner's shrine summons the host's boss, which the joiner sees by its own
  shrine; the portal takes both to the next ring; a joiner whose host leaves before answering
  raises the shrine alone. A Seed Race raises a shrine per player, and a Horde War has no lap.
- *Unverified:* **none of it has been seen in a browser or over a real connection.** Not the
  lobby's World picker, not the lap panel stacked under the match panel at the top left (the
  three panels there now sit in one column, `#tl`, which also moved the seeded run panel), not
  the partner's line in the lap panel, not the "lap" and "shrine" lines in a Seed Race's panel.
  The two stacked panels reach about 260 px down the left edge, where the card tray also opens:
  on a short window the tray (drawn on top) may cover the lap panel while cards are up.
- *Limits:* the laps do not add up in co-op: two players who go round opposite ways and meet
  halfway have made no lap, and one of them still has to come all the way round. The joiner's
  shrine rises one round trip of the link after the host's. Everything heard from the other game
  is put on the copy nearest this hero, so a partner exactly half a lap away flips from ahead to
  behind with a step, and a boss that chases the joiner more than half a lap from the host turns
  back toward the nearer copy.

## 11. Suggested order of work

1. **Play it.** Ten minutes with a mouse will find more than everything above. Tune
   `src/config.js` first (air accel, dash exit speed, slide friction, jump height, camera
   distance and FOV in `scene.js`).
2. Play a full run on Standard and one on Brutal, and write down when the hero stops being in
   danger, if ever. Retune `THREAT`, `SCALING` and `HURT` in `src/config.js` from that, then
   decide whether a skilled player can be threatened at all, and rebalance spawns and enemy types
   around that answer (section 1).
3. Play each hero's ability and each evolution once and retune the outliers; then decide whether
   the Workshop's prices and bonuses give a good curve over the first ten runs (section 1).
4. Run the practice course by hand and move whatever is mis-spaced (section 6). Add a surf ramp
   and a lancer to it.
5. Add rotated/sloped collision solids so real ramps, surf and corner boosts become possible
   (section 3), then heavy melee and ziplines if Deadlock parity matters (section 2).
6. More content: weapon and item unlocks, quests, stage hazards (section 4).
7. Add music, give enemies real animation (section 6).
8. Versus: run `python3 tools/versusflow.py`, then link two real computers and play both modes
   once. Fix what that shows before tuning any of its numbers (section 8).
9. Co-op: after the link is known to work, play a stage together. Watch the partner's enemies
   for sliding and snapping, try a revive inside a crowd, and count frames with both hordes on
   screen. Only then touch `COOP` in `config.js` (section 9).
10. Seeded runs: open the Seeded run screen in a browser and play one seed twice. Fix what the
    screens look like first, then try Copy and Save as file from `play.cmd`, then decide from a
    few real scores whether `SCORE` rewards the right play (section 10).
