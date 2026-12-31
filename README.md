# MegaLock

A horde-survival roguelike in the style of Megabonk, played with Deadlock / Source-engine movement.
Weapons fire on their own; you steer. Runs in a browser, built on three.js, no assets: every model
is sculpted in code when the game loads and every sound is synthesised.

The look is a sculpted cartoon. Creatures, bosses, trees and props are smooth single-skin forms
(rounded shapes pressed together like clay, then meshed), shaded in flat bands of light and drawn
with a dark ink line around them. The heroes are built the older way, from faceted blocks.

All characters, enemies, bosses, weapons and names are original to this project. Only the genre
mechanics are borrowed.

## Play

Double-click `play.cmd`. It opens the game in its own Chrome or Edge window, where Ctrl+W does not
close it. Opening `index.html` in a browser tab works too, but there Ctrl+W closes the tab (see
below). Nothing to install, no server needed.

| Input | Action |
|---|---|
| W A S D | Move. In the air, hold A or D and turn the camera the same way to air strafe. |
| Mouse | Look |
| Space or Backspace (or mouse wheel) | Jump. Hold to bunny hop. Next to a wall in the air: wall jump. Otherwise: air jump (1 stamina). |
| Shift | Ground dash, 10 m (1 stamina). In the air: air dash, 8 m. |
| Space during a dash | Dash jump, while the stamina bars under the crosshair glow blue (1 more stamina). |
| C (or Left Ctrl) | Slide when fast (8.9 m/s) or on any slope. Hold it through a landing, or through the end of a dash, to carry the speed. |
| C, C in the air | Down dash (half a bar) |
| Push into a ledge while airborne | Mantle. Hold C during it to glide off the top. Tap Space in its last moments to superglide. |
| F (or E) | Interact: chests, shrines, idol, peddler, boss gate |
| Q (or right mouse button) | Hero ability. Each hero has one, on a cooldown shown in the slot at the bottom centre. |
| 1 / 2 / 3 | Take a card from the tray on the left: level-ups, shrine boons, prize chests. The game does not stop for them. |
| R / B / X with level-up cards up | Reroll the three cards / banish one for the rest of the run / skip for gold |
| G | In a Horde War match: send the attack you have charged to the other player |
| Esc / P | Pause, settings, build stats, key bindings |

These are the defaults. Every key can be changed in the Key bindings panel on the title and pause
screens: click a key to replace it, + to add another, × to remove it. Mouse buttons and the wheel
can be bound to anything you do in play (the wheel only to presses, not to movement). A key holds
one action at a time, so binding it somewhere new takes it from where it was. The card keys are
pressed during play, so they cannot share a key with a movement or ability key. Esc always pauses:
the browser releases the mouse on Esc no matter what the page wants. Bindings are saved with the
settings.

Graphics has four levels under Settings (Minimal, Low, Medium, High). The game starts on High, or
on Minimal when the browser is drawing without a graphics card, and steps down by itself if the
title screen cannot be drawn at a playable rate. Once you move the slider it is left alone.
Minimal leaves out the ink lines and draws creatures from rougher models.

Left Ctrl slides too, and Ctrl+W is the browser's "close" key. Started from `play.cmd` the game
swallows Ctrl+W (and Ctrl+F4), in play and in the menus; close the window with its × or Alt+F4.
A normal browser tab never lets a page have Ctrl+W, so there use C, or press the Fullscreen button
first (in fullscreen the browser hands the key over). The page also asks before closing while a
run is active. `play.cmd` uses your usual browser profile, so saves are shared with the tab.

### The run

- Kill things, collect the gems, pick one of three upgrades per level (weapons, tomes, 4 slots each).
  Once in a while a Legendary +1 Projectile card comes up: it takes no slot.
- **Cards do not stop the game.** A level-up puts its three cards in a tray at the left edge and the
  fight carries on. Press 1, 2 or 3 when you get to it. Level up again first and the next set waits
  behind it (the tray counts how many), so you can take them one after the other. Shrine boons and
  prize chests arrive the same way. Only the peddler's shop stops the game.
- **Evolutions.** Every weapon has an evolved form. Get the weapon to level 7 while holding its
  paired tome and the evolution is offered at the next level-up. The cards say which tome each
  weapon wants; the pause screen lists all of them.
- **Tome of Throngs.** +0.8% damage a level (more for a rarer card) for every enemy within 8 m of you,
  counting up to 20: worth more than Might in the thick of it, and nothing to a hero who keeps away.
  Needle & Thread evolves with it.
- **Tome of Echoes.** A 10% chance a level (more for a rarer card) that a blow lands again a beat
  later (0.38 s) for 60% of what it did, whichever weapon struck it. Past 100% it always does, with
  the rest as the chance of a third. An echo never crits and never echoes. Earworm and Cymbals
  evolve with it.
- **Crits past 100%.** Crit chance keeps counting past 100%, and then a crit can crit. At 115% every
  hit crits and 15% of them crit again; at 215% every hit crits twice and 15% three times. Each crit
  multiplies by the crit damage once more: with ×2 crit damage that is ×2, ×4, ×8. A number that
  crit grows bigger with each crit, and turns from yellow to orange once it crit more than once.
- **Your hero wears its weapons.** Every weapon taken goes on the figure and stays for the run: the
  Sixgun in a holster on the hip, the Storm Rod as a crown of lightning, Heavy Blast as a double
  barrel slung across the back, the Longbow over it, Hatchets crossed through the belt, Trip Mines
  strapped to the thighs, Shadow Fang as knives in the boots, Afterburn as jets on the heels that
  burn as you run, Frost Nova as a pauldron of ice, Orbit Stones circling the waist, a Halo over the
  head, the Cleaver at the hip, the Ember Wand through the belt, the Chakram between the shoulder
  blades, Divine Dogs as a wolf of shadow curled on the right shoulder, Wax Scrawl as a crayon
  tucked behind the right ear, Riptide as a band of seawater round the left wrist with a little wave
  curling off it, Spit Darts as a bracer of poison darts round the right forearm, Twin Blades as
  a sheathed blade down the back of each thigh, Juggling Clubs as three clubs juggling themselves in
  a little loop over the right shoulder, Wisecrack as a cracked speech bubble floating by the
  left side of the head, Needle & Thread as a reel of red thread on the left hip and Earworm as a
  harmonica on a wire rack round the neck. An evolved weapon is worn in a grander form. Shank's shotgun, Jinwoo's
  daggers, Scrawl's crayon, Snik's blowpipe, Aaron's blades and Bobbin's needle are already in their hands,
  Megumi's wolves already in his shadow, Coil's clubs already on her belt and Ruckus's harmonica
  already under his chin, so those nine are
  not worn twice. Of the loadout weapons (below), Zip wears Live Wire as copper wire wound round
  his left upper arm, Kai wears Whirlpool as a spiral shell on a cord round his neck, Dusty wears
  Dynamite as three sticks tucked into the front of his belt, Coil wears Fire Hoop as a hoop slung
  across her back and Hush wears Spotlight as a little stage lamp strapped to her left upper arm;
  the other eight come out of what their hero already holds (Snik & Tusk's two crossbows are in
  Tusk's forehooves). A co-op partner or a rival is drawn wearing theirs.
- **Banish.** With level-up cards in the tray, press B and then the number of a new weapon or tome:
  it is never offered again this run and you get three fresh cards. B again cancels. One banish and
  three rerolls per run to start with.
- Chests cost gold and give one item. Chests on top of towers and wall-jump chimneys are free, and
  those, like the ones bosses and challenge shrines leave, let you pick one of three.
- The peddler sells three items and will wheel out new stock for gold, as often as you can pay.
- Elites that turn up after the first few minutes carry a modifier (hasted, volatile, warded,
  splitting); the game names it when one arrives. Lancers circle at range, show the lane they are
  about to charge down, then charge: step out of the lane.
- Blue hoops are rally shrines: run or fly through one for a permanent boon (it turns to face
  you, and running close past it counts). That starts a clock to the nearest shrine still lit (on
  a Halo World ring, the next one further round the way you are going, so a chain never sends you
  back): a tall pillar of light, pinned to the minimap rim, its hoop skinned with light that draws in as
  the time runs out (the clock is also under the stage timer). Get there in time and that shrine's boons roll at a better rarity, and better
  again for every leg you make in a row, so the sixth shrine of a clean run is the jackpot. Run
  out of time and the chain starts over, but every shrine still pays a boon. Take every shrine on
  the stage in one chain and the last one is a perfect rally: a fanfare, a banner and fireworks.
- Golden statues stand all over every map, sixteen to a stage: on top of the arches, in the
  corners of ruins and out in the open (small pale dots on the minimap). Run into one and it
  shatters for a small buff that lasts the run: +1% damage, attack speed, move speed or max HP
  (these four come up most), or +1% crit chance, ability recharge, size or XP gain. A map holds
  the same statues with the same buffs for everybody who plays it. The pause menu counts how many
  you have found.
- Find the boss gate (purple triangle, pinned to the minimap rim), press F, kill the boss, step
  through the portal. Three stages. When the 10 minute stage timer runs out, the final swarm starts.

### Threat

How hard the horde comes at you is yours to set. Pick one of five levels under the heroes on the
title screen:

| Level | Enemy health | Damage | Speed | Numbers | Elites | The stage clock runs | Shards |
|---|---|---|---|---|---|---|---|
| Calm | ×0.75 | ×0.7 | ×0.95 | ×0.85 | ×0.8 as often | 15% slower | ×0.75 |
| Standard | ×1 | ×1 | ×1 | ×1 | ×1 | as written | ×1 |
| Hard | ×1.3 | ×1.25 | ×1.05 | ×1.1 | ×1.3 | 15% faster | ×1.25 |
| Brutal | ×1.7 | ×1.55 | ×1.1 | ×1.2 | ×1.6 | 30% faster | ×1.6 |
| Nightmare | ×2.2 | ×1.9 | ×1.15 | ×1.3 | ×2 | 50% faster | ×2 |

Everything the horde does is read from the stage clock: how tough enemies are, how many there are,
which kinds turn up. A faster clock brings all of it on sooner, so the gap between the levels
widens as a stage goes on. The boss follows the level too.

- **It can be changed during a run**, from the pause menu. What is already on the field stays as
  it is; everything that arrives afterwards follows the level you picked. So a run that has got
  too comfortable can be turned up on the spot, and one that has got out of hand turned down.
- **Higher levels pay more shards.** A run is paid for the time spent at each level, so raising
  it half way pays for the half it was on.
- The level shows next to the stage name unless it is Standard. The pause menu's build sheet
  shows what enemy health and damage are multiplied by at that moment, everything counted.
- The practice course has no horde and so no threat. Multiplayer: see below.

Three things about the horde hold at every level:

- **Its damage keeps climbing.** Enemy health and enemy damage both grow with the square of the
  stage clock, so armour, regeneration and lifesteal do not simply outgrow what hits them.
- **A stage does not start you over.** The next stage starts no lower on the curve than 60% of
  the minutes you have already played. Staying to farm a stage to its last second makes the next
  one start harder; a quick run through does not.
- **A crowd hurts more than one enemy.** After a blow lands, nothing else can for 0.75 s. Every
  blow turned away in that time takes a little off it, down to 0.3 s. One enemy hits exactly as
  often as before; standing in the middle of twenty gets you hit about twice as often.

### Between runs

- **Shards.** Every run pays shards when it ends, win or lose, for kills, levels, bosses, stages
  and time survived.
- **Workshop** (title screen). Spend shards on permanent upgrades that apply to every hero: health,
  damage, speed and so on, plus extra rerolls and banishes, starting gold, more shards per run and
  one revive per run. Refund all gives every shard back, so nothing bought there is a mistake.
- **Heroes.** Thirteen in all. Twelve are open from the start: Zip, Shank (a shotgun up close, a fan of
  ricocheting shanks), Jinwoo (twin daggers, shadow soldiers raised where enemies fell), Megumi (a
  pair of shadow wolves that lunge out of his shadow to bite whatever is close, and Ten Shadows: an
  ox, a wolf and a great owl that rise from it and charge in straight lines through the crowd),
  Scrawl, Kai Frost, Snik & Tusk, Aaron Hunter, Coil, Hush, Bobbin and Ruckus. Dusty opens by a deed (beat a
  boss) or can be bought with shards from the title screen.

  Pick Shank there (or click him again) and he tucks the shotgun into his belt, runs a comb through
  his pompadour and draws it again with a spin.

  Megumi keeps his hands locked together in a sign in front of him, letting go only to slide, climb
  or ride a slope.

  Scrawl is a doodle come off a page of a notebook: a sheet of ruled paper for a chest, stick-thin
  ink limbs, a scribble for hair and a wax crayon in his fist. He scribbles jagged lines of crayon
  out through the nearest enemy, cutting everything along them, and his Fight Cloud is a scuffle
  cloud with arms and legs flailing out of it that tumbles after the horde, dragging in and
  pummelling whatever it catches.

  Kai is a surfer with frost-white hair swept to one side, an open ice-blue jacket over a bare
  chest, torn board shorts, bare feet and a jagged crystal surfboard tucked under his right arm.
  Riptide sends a wave rolling out in a straight line at the nearest enemy, hitting everything in
  its way and pushing it back. Cold Snap sends out a frozen wave of its own, and for 6 s every wave
  freezes into a trail of ice behind it: enemies on the ice are chilled and hurt, and on it Kai
  moves 35% faster and his slides barely slow. When the time is up the ice melts. A slide on the ice
  faster than 17.5 m/s keeps it freezing under him wherever he goes, and none of it melts, until he
  drops below that speed; all that time a frozen wave rides at the nose of his board, hitting and
  chilling whatever it reaches and throwing it out of his way, however heavy, too dazed for a
  moment to hit back (as Tusk's charge does). Faster than 17.5 m/s his slides lose nothing
  to friction, and his soft speed cap starts at 17.6 m/s rather than everyone else's 14, so on the
  flat a slide that fast never ends. A hill pulls his slides back half as hard as anyone's going up
  it and just as hard down it, so he rides hills like waves. There, on the ice and down any slope he
  surfs, he drops the board under his feet and rides it.

  Snik & Tusk are two: a small, hunched goblin in a hood of leather patches, his ears out to the
  sides as long as his head is wide and a bone blowpipe at his lips, perched in the saddle of a
  bulky boar with oversized curved tusks and a bristly mohawk down his spine. Tusk goes where you
  steer, facing the way he runs (or backing up, if that is toward the camera), and Snik turns in the
  saddle to aim. Faster than 14 m/s Tusk charges: he puts his head down, his tusks glow hot and
  stream sparks, and whatever is just in front of him is gored, thrown aside and too dazed to hit
  back for half a second. A gore does 20 damage at 14 m/s, more the faster he goes, and grows with
  his level as thorns do; each enemy is gored once a pass. Spit Darts is a volley of poison darts,
  one at each of the nearest enemies in mid range: each stings, and its poison hurts again every
  half second for 3 s, up to four doses in one enemy. Hog Launch: Tusk bucks and kicks Snik high
  into the air, and for 3 s he spins up there raining lobbed poison darts on every enemy below, then
  crashes back into the saddle, throwing back whatever is close. In their other loadout (Boar
  Bearer, below) it is the other way round: Snik walks on his own feet, holding Tusk up over his
  head, and Tusk turns up there to aim and shoots a crossbow from each forehoof. His ability there
  is Hog Toss: Snik throws Tusk up, and Tusk rains poisoned bolts down for 3 s before dropping back
  into Snik's hands.

  Aaron Hunter is a tall, lean soldier with short, messy dark-brown hair and big green eyes, in a
  light-brown military jacket cropped at the ribs with crossed swords on a shield sewn on its back
  and over his heart, white trousers, a brown sash and tall leather boots, a long blade in each hand
  and the gear of his anchor line on his hips. Twin Blades cut twice at the nearest enemy, and the
  faster he is moving the harder and farther they cut: twice as hard at 20 m/s. Anchor Line shoots
  an anchor where the crosshair points, up to 60 m away, spearing whatever it passes. It bites into
  the wall, roof or ground it hits and the line winds him in toward it at 11 m/s, swinging, until
  the ability key is pressed again; then he flies on with all the speed he had. The line takes in
  any slack as he goes, so it is never longer than he is from the anchor. While he is on the line,
  Dash vents steam from the gear instead of dashing: a burst on the press and a steady jet while it
  is held, the way he steers (forward is where the camera looks, up or down with it) or on along his
  swing with no key held. The steam bar under the stamina bars pays for each shot and every burst.
  It refills while he is off the line, and with every kill. Flying fast past enemies on the line
  cuts them, and on it he goes no faster than 28 m/s.

  Coil is a circus acrobat on curved leaf-spring jumping stilts, tall and thin in a striped leotard
  with a juggler's belt, a gold feather standing up out of her topknot. Everyone else hops off the
  ground and keeps clear of the horde; Coil hops off the horde, and the ground is the slow part. She
  cannot slide, and on the ground the stilts bounce her along in low hops whether you want them to
  or not; each touch of the ground costs her speed, and she runs 10% slower on it. Holding C plants
  the stilts: she stops and winds the springs, for up to a second, and a jump out of that launches
  her as high as a bounce pad (17 m/s up). Coming down on an enemy is a stomp: it hurts it, more the
  faster she was falling (16 damage at 9 m/s, growing with her level as thorns do), and bounces her
  off with all her speed along the ground and her air jump and air dash back. A brute is a tall
  springboard and a skitter barely lifts her; wisps and shades hunting her hover just under her
  feet, so they are a ladder into the sky. Each stomp in a chain bounces her a little higher and
  adds a stack, +6% damage on everything she does, up to 10; the stilts touching the ground end the
  chain. A bloat stomped on goes off under her: she takes 40% of the blast and is thrown 22 m/s up.
  She gains +0.5% damage while off the ground every level. Juggling Clubs lobs a club at each of the
  nearest enemies that bounces on from head to head, twice (three times if thrown from the air).
  Trampoline puts a trampoline under her for 8 s: whatever walks onto it is thrown into the air, and
  a stomp on a thrown enemy counts double; it throws her up too, without ending her chain. The bar
  under the stamina bars counts her stacks.

  Hush is a ventriloquist in a plum velvet tailcoat with a collar that stands up over her mouth, so
  nobody ever sees her lips move, and Natter, a wooden dummy with a hinged jaw and a monocle, on her
  left arm. Dash throws Natter instead of her, where the camera looks, for a bar of stamina: about
  12 m from standing, further and higher looking up, shorter looking down, higher from a jump, and
  her own speed goes with him, so running throws him further. He sticks to the first wall he hits. Dash again, free, puts her where he is, up
  to 40 m away, still going as she was (out of a slide she arrives sliding, falling she keeps
  falling) and 4 m/s faster along the ground where the camera faces, and him back on her arm; swapped
  to him on a wall, she is on it with a fresh wall jump, and the boost runs along the wall, never off
  it. She makes a show of it: where she was, a copy of her twirls away to nothing and goes up in a
  puff, a trail of sparks runs to her, and she spins out of a puff where he was, her free arm flung
  out, while Natter says ta-da. Throw, swap, throw, swap at a run carries her about 38 m. From a throw until she next stands on
  the ground, the drag that holds back anything faster than 14 m/s in the air is 30% weaker on her.
  While he is out, everything within 10 m of
  him (but a boss) hunts him instead of her and hits him; he has 35% of her max HP, and if he breaks
  he is back on her arm 8 s later, with no dash until then. Wisecrack flings a cracked speech bubble
  at the nearest enemy that bursts into sharp letters. It is a double act: with Natter on her arm
  every other bubble comes from his mouth, jaw flapping, and while he is out he flings his own at
  whatever is hunting him. Punchline: everything hunting him is stunned with laughter for 2 s and
  takes a heavy hit, and he snaps back to her arm (on her arm, he tells it to what is close round
  her). She gains +1% evasion every level. The bar under the stamina bars is Natter's health.

  Bobbin is a rag doll with one button eye, thick braids of red yarn, a needle as long as her leg and
  a great spool of thread on her back. The thread pays out behind her wherever she goes, a line of
  red stitches along the ground up to 46 m long that comes undone after 9 s. Cross it, or come back
  within a stride of it, and the loop she has drawn pulls tight: everything inside is hurt, dragged
  toward the middle and bound for 1.6 s, 5% harder for each enemy in it past the first (up to 20),
  and she gets half a stamina bar back. It makes no odds what shape it is or whether she was running,
  sliding or in the air; running straight back along the line is no loop. Drawstring reels her in,
  straight across and untouchable, to the ring at the far end of her thread, closing whatever shape
  she had drawn 25% harder than a loop, so half a circle round the horde is enough. It needs 9 m of
  thread out, and a wall in the way ends it there. Needle & Thread darts through four enemies and
  sews them together for 4 s: whatever hurts one hurts the others for a quarter as much, whichever
  weapon did it. She also hits 0.4% harder for each enemy within 8 m (up to 20), and more so every
  level. The bar under the stamina bars is how much thread is out, orange while there is too little
  for Drawstring.

  Ruckus is a one-man band: a straw boater, a bass drum on his back with a pair of cymbals on top, a
  horn over one shoulder, a harmonica on a rack under his chin and bells at his ankles. A beat runs
  for the whole of his run, and its tempo is his own jump: a hop on flat ground is exactly two beats
  long, so holding Jump from the beat keeps time by itself. A jump, air jump, wall jump, dash, dash
  jump or down dash made on the beat (within 65 ms of it) rings out a note, which hurts and pushes
  back everything within 4.5 m and hits 8% harder every level, and adds a stack of Groove: +4%
  attack speed a stack, up to 8. A move off the beat does neither and costs nothing by itself, but
  Groove fades: a stack after three beats with no move on the beat and another every two beats
  after, so one missed hop costs one stack. Out of time on flat ground he stays out of time; the
  way back in is anything that changes when he lands (let go of Jump and press it on the beat, an
  air jump, a dash, a down dash, a wall, a slope). The band follows him a little, so being steadily
  a touch early or late does not drift out of the window. The ring at his feet closes on the beat
  and turns pale while a move would count, and a near miss says "early" or "late". The band plays
  the beat aloud, oom-pah, fuller as the Groove builds, and his notes climb a scale. Drum Solo: for
  5 s the drum thumps by itself on every beat, a wider ring of sound; every move rings out a note,
  in time or not (though none of them earns Groove), and Groove does not fade. Started on the beat
  it lasts 7 s. Earworm plays a note at the nearest enemy and the tune sticks in its head for 12
  beats, hurting it on every beat; every fourth beat everyone who has it passes it on to the enemy
  nearest them, and when a carrier dies its song moves to whoever is closest. The bar under the
  stamina bars is his Groove, lit while a move made now would be on the beat.
- **Loadouts.** Every hero has a second way to play, as in Risk of Rain 2. Pick it from the row of
  weapon buttons under the hero's name on the title screen, under the skins (the first button is
  the hero's own weapon, **Classic**), or under Your hero in the multiplayer lobby. A loadout
  starts the hero with a weapon of its own, and its stats lean another way; the ability and the
  look stay the hero's, except in Snik & Tusk's, where Snik carries Tusk, and in Jinwoo's, where
  his soldiers do the fighting and he stands with his arms folded, no daggers in his hands (on the
  title screen one of them climbs out of a pool of shadow to stand guard at his shoulder). The
  pick is kept for each hero in the save, and a co-op partner or rival sees which you play. A
  loadout's weapon is its hero's alone: no level-up ever offers it, to anyone, and it evolves with
  the same tome as the hero's own weapon.

  | Hero | Loadout | Starts with | How it plays |
  |---|---|---|---|
  | Zip | Spark Runner | Live Wire | Running charges him up: every few metres the charge jumps to the nearest enemy as an arc of lightning and on to two more, so the faster he goes the more often it fires. Instead of +0.8% damage he gets +0.8% attack speed per m/s over 8, which shortens the run between arcs too. Evolves into Tesla Stride. |
  | Shank | Slugger | Slug Shot | One heavy slug straight through the nearest enemy and the whole line behind it, out to 30 m, hitting 15% harder for each enemy it goes through. 105 HP instead of 120, and 10% crit chance. Evolves into Breaching Round. |
  | Jinwoo | Shadow Hunter | Shadow Soldiers | A soldier of shadow rises behind each of the nearest enemies in mid range, cuts it once and vanishes. One whose cut crits flashes its blade and is cast again at whatever is closest, with three quarters of the crit chance, so a lucky run of crits chains on. Its Slashes upgrade has every soldier cut once more before it goes, and every cut that crits casts another. 15% crit chance, and +0.4% crit chance a level instead of crit damage. Evolves into Shadow Legion. |
  | Megumi | Shadow Binder | Shadow Mire | Pools of shadow open under the crowd, and thorns stab up out of them, cutting and slowing whatever stands in them. Everything he casts is 10% bigger, 0.8% bigger again every level, instead of his ability recharging faster. Evolves into Abyssal Mire. |
  | Scrawl | Magic Marker | Crayon Circle | A circle of crayon scribbled round the nearest enemy snaps tight, cutting everything inside it and pulling it in. Starts 15% luckier and learns 1% faster a level, the other way round from his own. Evolves into Magic Circle. |
  | Kai Frost | Tide Caller | Whirlpool | Whirlpools drag the crowd into their middle and churn it, then slap down on what is left: he gathers them where Riptide scatters them. His currents last 20% longer instead of his hits pushing harder; his slides are his own. Evolves into Maelstrom. |
  | Snik & Tusk | Boar Bearer | Twin Crossbows | Snik carries Tusk over his head, and Tusk shoots his two crossbows in turn at the nearest enemy, out to 20 m, getting into a rhythm while there is something to shoot: each bolt comes a little sooner, up to twice as fast. Hog Toss in place of Hog Launch. 130 HP, no thorns and no charge; attack speed +0.8% a level instead of longer poison. Evolves into Hog Wild (in full rhythm both crossbows shoot at once). |
  | Aaron Hunter | Siege Scout | Blast Lances | The gear on his hips fires lances that stick in the nearest enemy and blow up a moment later, harder the faster he is moving, as his blades are. His anchor line recharges 0.6% faster every level instead of his speed adding to his damage. Evolves into Thunderhead. |
  | Coil | Hoop Diver | Fire Hoop | A burning hoop rolled along the ground at the nearest enemy, through everything in its way for 16 m. Everything she throws is 1% bigger every level instead of her damage off the ground growing. Evolves into Ring of Fire, with the Tome of Greed. |
  | Hush | Headliner | Spotlight | A pool of stage light falls on the nearest crowd (on Natter, while he is out) and follows it, burning everything in it. Natter has half her max HP, she has 95 HP, and her act runs 1% longer every level instead of her evasion growing. Evolves into Limelight, with the Tome of Mending. |
  | Bobbin | Pin Doctor | Dressmaker's Pins | Three pins at a time, all at the nearest enemy, and they stay in it. The sixth pulls them all out at once for five times a pin's damage, and twice to whatever is close round it, so she picks on the big ones. 10% crit chance and +1.5% crit damage a level instead of hitting harder in a crowd; the thread is the same. Evolves into Voodoo Doll, with the Tome of Throngs. |
  | Ruckus | Percussionist | Cymbals | A pair of cymbals thrown out wide round the nearest enemy, which clap together on it two beats later: the crash hurts everything close, and each cymbal cuts what it passes on the way in for a third as much. His Groove is +4% damage a stack instead of attack speed; the beat is the same. Evolves into Grand Finale, with the Tome of Echoes. |
  | Dusty | Prospector | Dynamite | Lit sticks lobbed into the path of the crowd, skipping once and going off when the fuse burns down. +1% damage a level instead of attack speed. Evolves into Nitro. |

  The loadout weapons trade with the heroes' own: the pools and whirlpools clear a crowd better but
  hit one big enemy (a boss) far less hard; the slug, soldiers, bolts and lances reach farther.

- **Skins.** Every hero has a second look to wear. Pick it from the row of buttons under the
  hero's name on the title screen (Classic is the hero's own), or under Your hero in the
  multiplayer lobby. A skin is only a look: the weapon, the ability, the stats and what the hero
  holds stay the hero's. The pick is kept for each hero in the save, a locked hero can be dressed
  ahead of time, and a co-op partner or rival sees you in yours. They cost nothing.

  | Hero | Skin | |
  |---|---|---|
  | Zip | Roller Disco | Hot pink satin, headphones over the cap, a boombox where the satchel was, roller skates with wheels that light up |
  | Shank | Prom King | A powder-blue tux jacket, ruffles, a bow tie and sash, a gold-plated sawn-off and a crown that bounces on his quiff |
  | Jinwoo | Daybreak | His shadow turned inside out: a white coat stitched with gold, golden hair, light rising off his shoulder |
  | Megumi | Summer Festival | An indigo yukata and orange obi, wooden geta, a wolf mask pushed up on the side of his head |
  | Scrawl | Blueprint | White lines on blueprint paper ruled into a grid, a house drawn on his chest, a pencil instead of the crayon |
  | Kai Frost | Aloha | A coral shirt with flowers, shades, a lei, sun-bleached hair and a wooden longboard, carried and ridden as the ice one |
  | Aaron Hunter | Steamwright | An oxblood leather jacket over a linen shirt, canvas trousers, a green sash, copper canisters and brass goggles pushed up on his brow |
  | Snik & Tusk | Royal Swine | A velvet hood sewn with gold, a tin crown and a gilded blowpipe, on a boar scrubbed pink with gold-capped tusks and a crimson saddle |
  | Coil | Midnight Trapeze | A navy leotard striped in silver and scattered with sequins, silver springs and a white plume |
  | Hush | Opening Night | A white tailcoat with gold facings over a black shirt, a red rose, platinum hair, and Natter in his best red suit |
  | Bobbin | Hex Doll | A voodoo doll: sackcloth and black yarn, a violet smock, a bone button eye, a heart that glows through the stitches and three pins left in her head |
  | Ruckus | Drum Major | At the head of the parade: a scarlet tunic frogged in gold with fringed epaulettes, navy trousers, white spats, a tall black shako with a white plume and a parade drum in royal blue |
  | Dusty | Star Ranger | A space cowboy: white duster, moon boots, a visor glowing under the brim, a marshal's star, spurs that spark |
- **Practice** (title screen). A course with no timer and no horde: a bunny hop lane, dash-jump
  gaps, mantle steps, a wall-jump chimney, a slide hill with a kicker, a bounce pad, strafe pillars
  and a yard of training dummies. Each station says what it trains when you walk into it. Nothing
  done there is recorded or paid.

### Halo World

A run whose three stages are on the inside of a giant ring. Press **Halo World** on the title
screen.

- **The ring.** The ground is a band about 130 m across and 2.6 km round, with a steep rim you
  can surf along each edge and a wall above it. Ahead and behind, the ground climbs into the sky.
  Look up and the far side of the ring arches overhead, 840 m away, with a planet hanging beside
  it. The stages are the usual three (Verdant Hollow, Sunken Dunes, Ashen Reach), each laid out
  round a ring.
- **One lap raises the boss.** There is no gate to find. Run all the way round, either way, and
  come back to the start line: the band of light across the ring between two towers whose beams
  show from far round the ring. The panel at the top left counts the lap. When it is done, the
  boss shrine rises 110 m past the start line. Summon the boss there as usual, and its portal
  takes you to the next ring.
- The stage timer, the horde, shrines and chests work as in any run, and a Halo World run is
  recorded and pays shards like any other. A ring holds more of everything, as it has about three
  times a crater's room, but rally shrines and golden statues are only a little more common.
- **With a friend.** Pick Halo World as the world in the multiplayer lobby and every mode is played
  on rings (see Multiplayer below). Seeded runs are on craters only.

### Seeded runs

A run built from a seed you choose, with a score you can send to a friend to beat. Nothing goes
over a network: the score travels as a short code, sent however you like (a message, a note, a
file on a stick). Press **Seeded run** on the title screen.

- **The seed** is any word of up to ten letters and digits; **New** gives one nobody has played.
  The same seed gives the same maps, stage after stage, and the same cards: level-up choices,
  shrine boons, chests and shop stock. (The cards stay the same for as long as the builds do;
  pick differently and what is left in each pool differs too. A shrine offers the same three
  boons either way, but how rare they are depends on your rally chain.) The horde is not fixed: what
  spawns where follows your hero.
- **Everybody starts level.** Every hero is open, Workshop upgrades are left out, and the threat
  a run starts on stays for the whole run. A board is a seed, a hero, its loadout and a threat
  together: change one and it is another board with its own scores. Picking a hero picks the
  loadout it has on the title screen; the row under the heroes changes it for the seed alone.
- **The score** is 10 a kill, 250 a level, 5,000 a boss plus 20 for every second left on the
  stage timer when it falls, and 10,000 for the third boss. It counts up in the panel at the top
  left, with the next score on the board to get past under it. It never goes down, and it keeps
  counting if you play on after the win.
- **Sending it.** The end screen shows the score and a challenge code such as
  `ML1-PIZZA-DUSTY-2-1176-N-1F4-2-KY-KEEMS-J3D2K`. **Copy challenge code** puts it on the
  clipboard; **Save as file** writes a small text file with the code in it. The code always
  carries your best on that board. The Seeded run screen shows the same code for any board you
  have played, and for one you have not it passes on the seed, hero and threat with no score. A
  hero in its other loadout has it after a dot (`KAI.UNDERTOW`).
- **Taking one on.** On the Seeded run screen, paste the code into the box (the whole message it
  came in will do) or open the file. That sets the seed, hero, loadout and threat and puts the sender's
  score on the board; **Start** plays it. The end screen says who you got past and who is still
  ahead. Send your own code back.
- Type a name on either screen and your codes carry it. Small letters, spaces and line breaks in
  a pasted code are forgiven; a wrong character is caught and said.
- A seeded run is recorded and pays shards like any other run. A run the dev toolkit touched has
  no score. The save keeps the 40 boards used most recently, with the 8 best rival scores on each.
- **A code is not proof.** Its last part is a check that catches a mistyped or half-copied code.
  It does not stop somebody who reads the source from writing a code for a score they never made.

### Cutscenes

Every hero has a cutscene: a reveal trailer of about a quarter of a minute, ending on a card with
their name. Press **Watch cutscene** under the hero's name on the title screen (a locked hero has one
too). They never play by themselves. Any key or a click ends one. They are drawn live by the game, in
the skin the hero is wearing, and are gentler (no shaking, soft flashes) if your system is set to
reduce motion.

### Multiplayer (co-op and 1v1)

Two players, each on their own computer: side by side in one stage in **Co-op**, or each fighting
their own horde in their own copy of the stage in the three 1v1 modes. Press **Multiplayer** on the
title screen.

**Linking up.** One five letter code, once per session:

1. One player presses **Host a match** and tells the other the code it shows, such as `KRTMB`.
2. The other types it under **Join a match** and presses **Join**. Both land in the lobby.

It makes no difference where each player's game came from. Two copies opened from a folder
(`play.cmd`), two players on the hosted page, or one of each all link up the same way; both only
need to be on the internet, and on the same version of the game.

The code is how the two games find each other. While a link is being made, each game is connected to
three public message brokers (`broker.emqx.io`, `broker.hivemq.com`, `test.mosquitto.org`; any one
of them working is enough) and passes the other its address through them, locked with a key made
from the code so the brokers cannot read it. Each game also asks a public address server
(`stun.l.google.com`, `stun.cloudflare.com`) what its address looks like from outside. Once the two
are linked they leave the brokers and talk directly: nothing of the match itself goes through
anybody else. A code is used up when the other player joins, and a new one is made each time you
host.

Some networks do not allow direct connections at all (some office, school and mobile networks).
There the game says so after about twenty seconds, and there is no fallback.

To try it alone, open the game in two windows of the same browser, open the Multiplayer screen in
both and press **Link windows** in both.

**The lobby.** Each player picks a hero (all thirteen are open here), its loadout and its skin, and
presses Ready. The host, who
opened the match, picks the mode and the world: **Craters**, the usual stages, or **Halo World**,
the same stages on the inside of a giant ring (see Halo World above). A new lobby starts on
craters. A match starts when both are ready, after a three second count.

**Co-op.** One run for two: the same stage, the same horde, the same boss, the same portal. It is
a real run. Your Workshop upgrades count, and it is recorded and pays shards like a run of your
own.

- **The horde.** Every enemy hunts one of the two players, and either of you can kill it. There
  are more of them than in a solo run and they are tougher, and the boss has close to twice its
  health.
- **Threat.** The host picks the level in the lobby (it starts on the one the host plays at
  alone) and can change it during the run from the run menu; both games follow at once. Each
  player's shards are multiplied by it.
- **Loot is per player.** A kill near you drops XP and gold in your game whoever made it, and your
  partner's game drops its own for them: nothing to race for. A kill far from you (about 85 m)
  pays you nothing. Chests, shrines and the peddler are your own too; the level-up cards are not
  shared.
- **Down, not dead.** A hero whose health runs out goes down where they stand (after the
  Workshop's revive, if you bought it). The partner gets them up by standing within 3.5 m for
  three seconds; walking away drains the count. They rise with 40% health and three seconds of
  safety. Killing the boss or changing stage gets a downed hero up as well. With both down the run
  is over.
- **The boss.** Either player can summon it at the gate. It goes for each of you in turn, and
  never for a hero who is down.
- **The portal.** The first player in starts an eight second count on both screens; you go when
  the other steps in or the count runs out, together either way.
- **Leaving.** "Leave to lobby" in the run menu ends your run there (it is recorded and paid), and
  your partner plays on alone. So does a lost connection: twelve seconds of silence and the run
  becomes a solo run for whoever is still there, pause key and all. A hero who was down when the
  partner left is dead.

Your partner is drawn solid in your stage, with a teal diamond on the minimap (red while they are
down), and the panel at the top left shows their health, level, kills and distance.

**Seed Race.** Best of three rounds, one per stage. Both players get the same map and are offered
the same cards: the same level-up choices, the same shrine boons, the same chests and shop stock.
(The offers stay the same for as long as the two builds do; once you pick differently, what is
left in each pool differs too. A shrine's three boons match, but the player who reached it on a
longer rally chain gets them at a better rarity.) The first to kill the stage boss takes the round. Dying gives the
round away. Your build carries from round to round; your health is refilled. The other player
shows as a see-through figure in your stage and as a teal diamond on the minimap, and the panel
at the top of the screen shows their level and how far along their boss fight is.

**Horde War.** One round on one map, no boss, last one alive wins. Kills fill a meter, and a full
meter banks a charge, up to three. Kills made while moving fast (12 m/s, and more again at
18 m/s) or in the air fill it faster: up to three times as fast for both at once. Press G to
spend what you have banked on the other player:

| Charges | What arrives on their side, 2.5 seconds after a warning |
|---|---|
| 1 | A pack of lancers |
| 2 | A warded elite lancer |
| 3 | A pack of volatile elites |

All of them grow with the match clock, and a charge costs more as the match goes on. A fourth
charge sends the big one by itself. What a rival sends drops XP when killed, and nothing else.

**High Score Challenge.** One full run each, and the higher score wins. Both players get the same
three maps and are offered the same cards, as in a Seed Race, but each plays at their own pace:
find the gate, kill the boss, loot the chests and take the portal, stage after stage, as in a run
of your own. The score is a seeded run's: 10 a kill, 250 a level, 5,000 a boss plus 20 for every
second left on the stage timer when it falls, and 10,000 for the third boss.

- **A run is over** when the hero falls or the third boss does. Its score is final from that
  moment.
- **The match is decided** when both runs are over (the higher score wins; the same score is a
  draw), or as soon as a player still going passes the final score of a run that is over. Scores
  only go up, so that player has won, and their run stops there.
- **While you wait.** A player whose run is over gets the end screen, which follows the rival's
  score as it climbs until the match is decided. Leaving from there forfeits the match.

The panel at the top left shows both scores, each player's stage and bosses (the dots), and how
far ahead or behind you are. Your rival shows as a see-through figure only while you are both on
the same stage.

**On Halo World.** Every map of the match is a ring built from the match seed, so both players get
the same rings. There is no gate: a lap raises the boss shrine, as in a Halo World run of your own,
and the lap panel sits under the match panel at the top left.

- **Co-op.** The first of you to come all the way round raises the shrine for both, at the same
  spot past the start line in both games, and the other player is told how far off it is. You can
  split up and go round opposite ways. The lap panel shows how far round your partner is.
- **Seed Race and High Score Challenge.** Each of you runs your own lap in your own copy of the
  ring. In a Seed Race the match panel shows how far round each of you is until a shrine is up.
- **Horde War.** It has no boss, so there is no lap and no shrine: the ring is just room to run.

**Rules that differ from a normal run.** In every mode the clock never stops: the pause key opens
a menu, and cards and the shop are dealt with while the horde keeps coming. In the three 1v1 modes
Workshop upgrades are off for both players, the threat level is always Standard, a match is not
recorded and pays no shards, and
leaving, closing the page or losing the connection for 12 seconds gives the match to the other
player.

## Develop

```
npm install        # three + esbuild
npm run build      # bundles src/main.js -> game.js (what index.html loads)
npm run watch      # rebuild on change
npm test           # every check below, in node, no browser: over a thousand, in about ten seconds
node tests/fuzz.test.mjs 16 300     # random-input fuzz on 16 generated maps, 300 s each
node tools/photo.mjs hero:kai --view all   # pictures on a blank background (see Toolkit for agents below)
node tools/hero.mjs check                  # is every hero wired in everywhere it has to be?
node tools/film.mjs zip                    # a hero's cutscene as a contact sheet (check zip: does it hold up?)
node tools/modelshots.mjs [heroes skins gear enemies bosses trees scatter props fx]
                   # contact sheets of the models, drawn in node (no browser, no graphics card)
                   # -> <temp dir>/megalock_models; --yaw degrees  --size pixels  --rough 1.8 (Minimal's creatures)
                   # gear: each weapon worn on its own; heroes --gear sixgun,halo+ (+ evolved, or all) dresses them
                   # skins: each hero beside itself in each of its skins, front and back (--only, --gear work here too)
python3 tools/smoke.py --secs 300 --bot fight          # headless bot run (needs playwright + chromium)
python3 tools/shots.py                                  # staged screenshots -> <temp dir>/megalock_shots
python3 tools/short.py kai                              # a vertical video for YouTube Shorts -> shorts/kai.mp4 (needs ffmpeg)
node tools/roster.mjs jinwoo                            # the grid of heroes a Short ends on, as a picture -> shorts/roster-jinwoo.png
node tools/thumbs.mjs kai                               # three thumbnails for a Short, one in each style -> shorts/thumbs/ (no graphics card)
python3 tools/realflow.py                               # real clicks/keys/pointer-lock path
python3 tools/bindflow.py                               # key binding checks: rebind, conflicts, mouse, save
python3 tools/features.py                               # Workshop, unlocks, banish, every evolution and ability, lancers, practice
python3 tools/devflow.py                                # dev toolkit: panel, hotkeys, cheats, time scale, noclip, save tools
python3 tools/versusflow.py                             # versus: two pages linked as two windows play a race and a war
```

The Python tools draw on the graphics card. Set `MEGALOCK_GL=software` to run them without one
(slow, and it loads every processor core).

`game.js` is a build product checked in so the game runs by double-click. After editing anything in
`src/`, run `npm run build`.

**What `npm test` checks.** Each file also runs on its own: `node tests/<name>.test.mjs`.

| File | What it checks |
|---|---|
| `tests/movement.test.mjs` | The movement controller, scripted on a small hand-built world |
| `tests/systems.test.mjs` | Upgrades, unlocks, evolutions, stats, key bindings, held keys, the practice course, the card tray's queue, the shrine circuit, golden statues, crit chance past 100% (a crit that crits again, multiplying each time), the skins and loadouts kept in the save, the loadouts themselves (their weapons never dealt, their stats laid over the hero's), and the heroes' weapons and abilities |
| `tests/dev.test.mjs` | The dev toolkit's commands |
| `tests/versus.test.mjs` | Versus: two stand-in games linked in memory play a full Seed Race and a full Horde War; who wins a round, shared cards and maps, match codes, the skin each wears and the loadout each plays, a rival who leaves or goes quiet, the host's pick of craters or Halo World's rings |
| `tests/art.test.mjs` | The art: every model sculpts into sound geometry within its triangle budget, the hero wears what it holds (and what its loadout starts with), every hero in every skin stays in budget and stands on the ground, a skin changes only the look, every material finds its patch points in the three.js shaders |
| `tests/coop.test.mjs` | Co-op: two stand-in games share a horde and a boss, go down and get each other up, take the portal together, wipe, and carry on alone when one leaves; then co-op, a Seed Race and a Horde War on Halo World's rings (a partner a lap away by the count stands beside you, and one lap raises one shrine for both) |
| `tests/threat.test.mjs` | How the horde scales: the threat levels, the director's clock and curves, a crowd wearing down the grace after a blow, what a level pays |
| `tests/seeded.test.mjs` | Seeded runs: the dice and maps a seed fixes, the score, challenge codes made and read (a loadout in them too), the boards in the save (a loadout's apart from the hero's own), and two stand-in games playing one seed and passing a code from one to the other |
| `tests/halo.test.mjs` | Halo World: the ring meets itself at the start line, collision and movement carry on across it lap after lap, a lap raises the boss shrine, and the bend puts the far side of the ring overhead |
| `tests/heroes.test.mjs` | A 30-point audit of every hero, and the toolkit below |
| `tests/anchor.test.mjs` | Aaron's anchor line: the rope, the slack it takes in, the steam Dash vents on it, the anchor aimed down the crosshair and let go of, the steam tank, the ray it is aimed with on a crater and a ring, and Twin Blades at speed |
| `tests/gore.test.mjs` | Tusk's charge in the whole game: Snik through a line of grubs and one of brutes at 18 m/s, and nothing at 12 m/s or as another hero |
| `tests/loadouts.test.mjs` | The nine loadout weapons, each doing what its card says, plain and evolved (an arc that jumps, a slug through a line, a shadow soldier cast again on a crit and cutting twice with a second slash, and one standing guard beside Jinwoo on the title screen, pools and circles and whirlpools, crossbows that take turns and speed up, a lance that sticks, a fuse that burns); every kind of run started in a loadout; and every loadout weapon, plain and evolved, in a bot run |
| `tests/stilts.test.mjs` | Coil on her stilts in the whole game: the bounce she cannot stop, no slide, planting and winding, the launch, speed lost to the ground; stomps on a grub, a brute and a skitter (each higher), a chain building to ten stacks and the ground ending it, a bloat going off under her; the trampoline throwing a grub and her, double stomps on what it threw; wisps hovering under her feet; clubs bouncing from head to head; and Zip, who still slides and does not stomp |
| `tests/natter.test.mjs` | Hush and Natter in the whole game: Dash throwing him (about 12 m where the camera looks, whatever keys are held, up or down with it, higher from a jump, further with her running speed on top, stuck to a wall), the swap keeping her velocity and adding 4 m/s where the camera faces (falling, sliding, along a wall and not off it, with a wall jump), the show it puts on (a copy of her twirling away the way she spins, her spin out of a puff, the trail of sparks), throw-swap twice covering two throws, 30% less air drag on her from a throw until she is back on the ground, what is near him hunting and hitting him, his breaking and mending, his coming back when she is out of range, Punchline stunning and hurting what hunts him, Wisecrack from his mouth, out or on her arm taking turns with her; and Zip, who still dashes |
| `tests/thread.test.mjs` | Bobbin's thread in the whole game: paid out, coming undone, cut by a teleport; a loop closed on what is inside it and nothing else, what counts as one and what does not; Drawstring, with a wall in the way and into a new stage; Needle & Thread's seams, Dressmaker's Pins and the Tome of Throngs |
| `tests/beat.test.mjs` | Ruckus's beat in the whole game: a hop two beats long, Jump held from the beat keeping time and building Groove to its most, a note for every hop on the beat and what it reaches, hops between beats all missing, a dash on the beat, Groove fading a stack at a time, what Groove is worth in each loadout; Drum Solo (a thump every beat, notes in time or not, Groove held, longer from the beat); Earworm's songs (hurting on the beat, passed on once a bar, moving on from the dead) and Chart Topper; Cymbals and Grand Finale; the Tome of Echoes; another hero hearing none of it |
| `tests/cine.test.mjs` | The cutscenes: every hero has one, and each plays through with smooth frames, with uneven ones and in every skin with no errors, the hero in view, a sound length and never more than three flashes a second; in the whole game they start from the title screen and nowhere else, any key or click ends them, one that breaks lets go, and the light, lens, scene and effects are put back as they were |

### Toolkit for agents

Tools for working on the game without a browser, made so that an agent (Claude, or a person at a
terminal) can look at what it made, check it and measure it in a few seconds. All run in node, on
one core, with no graphics card. `CLAUDE.md` points agents here.

**Pictures** (`tools/photo.mjs`). Any model on a blank background, drawn by a small software
rasteriser with the game's cel bands and ink line (`tools/lib/raster.mjs`), a fraction of a second
a picture. The last line printed is the path of the PNG.

```
node tools/photo.mjs hero:dusty                         # one picture, three-quarter view, on white
node tools/photo.mjs hero:kai/aloha --view turn:8       # a skin, eight views round, in one sheet
node tools/photo.mjs hero:zip@wired                     # dressed for a loadout (its weapon worn)
node tools/photo.mjs hero:snik --pose run,slide,ride    # one picture a pose (--list names them all)
node tools/photo.mjs hero:shank --pose run --frames 8 --every 0.05    # an animation strip
node tools/photo.mjs heroes --view front --same-scale   # every hero side by side, at one scale
node tools/photo.mjs hero:zip --gear sixgun,halo+ --bg transparent --size 1024 --out zip.png
node tools/photo.mjs enemy:brute boss:cinder prop:chest gear:riptide+ fx:gem
```

Subjects are `hero:<id>[@<loadout>][/<skin>]`, `gear:<weapon>[+]`, `enemy:`, `boss:`, `prop:` and `fx:`, or a
whole group (`heroes skins gear enemies bosses props fx`). Views are `front back left right 3q top`,
`all`, `turn:N` or degrees. A floor disc under the model shows whether its feet meet the ground
(`--no-ground` leaves it out). Pictures go to `<temp dir>/megalock_photos` unless `--out` says
otherwise; `--json` prints a summary instead. `tools/modelshots.mjs` draws its contact sheets with
the same rasteriser.

**Heroes** (`tools/hero.mjs`).

```
node tools/hero.mjs list                    # every hero: weapon, ability, head, health, triangles, skins, loadouts
node tools/hero.mjs check [id ...]          # the audit: about 40 checks a hero, each failure with where to fix it
node tools/hero.mjs stats kai snik          # the stat sheet at levels 1 and 30, beside the field's average
node tools/hero.mjs sim [id ...] --secs 180 # a bot plays each hero: damage by weapon and ability, kills, hits taken
node tools/hero.mjs sim kai kai@undertow    # a hero beside itself in its other loadout (stats takes id@loadout too)
node tools/hero.mjs new bramble --name Bramble --like dusty --weapon chakram         # print the code for a new hero
node tools/hero.mjs new bramble --name Bramble --like dusty --weapon chakram --write # and put it in place
```

`check` covers the data (stats that exist, the look's colours), the weapon (icon, evolution, gear
or held), the ability (shape, icon, not shared), each loadout (its data, a weapon of its own with an
icon, worn or held, evolving with the hero's tome, and a bot run in it whose weapon must hit), the
figure in every skin (triangle budget from
`tests/art.test.mjs`, standing on the ground, whole in all 18 poses, wearing every weapon at once),
the head's entries in the per-head tables of `playermodel.js` and `gear.js`, and play (the ability
used with no enemies about, then a bot run that must throw nothing and draw nothing broken).
`npm test` runs it on every hero (`tests/heroes.test.mjs`).

`new` writes a hero that plays at once: an entry in `CHARACTERS` with the look of the hero named by
`--like`, an existing weapon, a stand-in ability (a shockwave) and a placeholder
icon. It then lists what is left: the TODOs (`check` fails until the blurb and the ability's
description are written), a weapon or head of their own, the open-hero count in
`tests/systems.test.mjs` and the README. Without `--write` it only prints.

`sim` is a bot, not a player: it kites a circle round the start, hops, dashes, fetches gems, uses
the ability when something is within 14 m and takes random cards. It is immortal unless `--mortal`
(a death refills health and counts as a down), so every hero plays the whole time. Kiting undersells
melee; `--style stand` lets the horde come. Use it to compare heroes with each other, not as the
truth about one.

**Cutscenes** (`tools/film.mjs`). The hero films in `src/cine/films`, drawn in node by a software
renderer that imitates the game's. `src/cine/README.md` is the guide to making one.

**Tall films** (`src/cine/shorts`) are made for YouTube Shorts: 9 wide to 16 high, and not in the game
itself. `tools/short.py` plays one in a real browser on the graphics card, a frame at a time, and writes
`shorts/<id>.mp4`: 1080 by 1920 at 60 frames a second, with its sound, as loud as YouTube plays things.
It takes about a minute a film and needs ffmpeg. Git ignores the videos.

```
node tools/film.mjs zip                                  # the whole film on one sheet
node tools/film.mjs zip --shot 2 --from 0.4 --to 0.9 --frames 8      # part of a shot ('splash' is the card)
node tools/film.mjs zip --shot 2 --at 0.45               # one frame, large
node tools/film.mjs zip --skin disco --aspect 1.2        # another skin, a squarer window
node tools/film.mjs check [id ...]                       # length, flashes, errors, the hero in view, the music
node tools/film.mjs shorts/kai                           # a tall film, and every option above works for it
```

**Tests** (`tools/newtest.mjs`, `tools/lib/headless.mjs`). `node tools/newtest.mjs <name> [--hero id]`
writes `tests/<name>.test.mjs` from a template that already passes and adds it to `npm test`. The
template uses the shared stand-in game, which any test or script can import:

```js
import { suite, makeGame, Bot } from '../tools/lib/headless.mjs';
const { check, done } = suite();            // check(name, cond, detail); done() prints and exits 1 on a failure
const g = await makeGame({ seed: 7 });      // the real Game on stand-ins, on a map from the seed
g.startRun('kai');                          // any hero, locked ones too
g.input.keys.add('forward');                // hold keys; g.input.edges.add('jump') presses once
for (let i = 0; i < 60; i++) g.frameStep(1 / 60);   // a frame: the game's step, then its draw calls, checked
const r = new Bot(g, { immortal: true }).play(60).report();   // damage, kills, hits taken, errors, draw faults
done();
```

`suite` on its own is in `tools/lib/suite.mjs`, which loads nothing else, so a test of pure logic
(the movement controller, the dev commands) can use it without building a game.

### Layout

| File | What it is |
|---|---|
| `src/config.js` | Every movement constant, in metres/seconds, each tagged with its source: `[DL]` Deadlock wiki, `[SRC]` Source/Quake convention, `[MB]` Megabonk, `[TUNED]` picked here. Start here to change feel. `TETHER` is Aaron's anchor line and its steam, `STILTS` Coil's stilts and stomps, `NATTER` Hush's dummy, `BEAT` Ruckus's beat and his Groove. Also how hard the game is: `THREAT` (the five levels and what each multiplies), `SCALING` (how the horde grows over a stage and from stage to stage) and `HURT` (the grace after a blow and what a crowd does to it). Start here to change difficulty. |
| `src/player.js` | The movement controller. Pure logic, no three.js. Source friction/accelerate/air-accelerate, plus dash, air dash, dash jump, down dash, air jump, wall jump, wall slide, slide, mantle, pads, Aaron's anchor line (`tether`: `hook`, `unhook`, `stepTether`, and `vent` for the steam Dash blows on it), Coil's stilts (`mods.stilts`: `stiltJump`, `hop`, `launch`, and `bounce` off an enemy) and Hush's swap (`swapTo`, which keeps her velocity). Emits events (`jump`, `dashjump`, `land`...) that the game turns into sound, particles and item effects. |
| `src/world.js` | Map generation and all collision queries. Heightfield terrain + axis-aligned boxes. Pure logic. Also `makeTestWorld()` for the tests and `makePracticeWorld()`, the practice course and its station texts. Code that keeps things inside the map asks the world (`playEdge`, `confine`) rather than measuring a radius, so the same code works on a ring. `ray` finds the first box or ground down a line (Aaron's anchor is aimed with it). |
| `src/ring.js` | Halo World's map. Pure logic. `RingWorld` is a strip `HALO.L` metres long whose two ends are the same place. Positions that move keep counting up as the hero goes round, and every lookup takes x back onto the map; boxes are shifted by whole laps to the copy nearest whoever asks. Also its generator, `lapsOf` and `gateSiteFor`. The ring's size, rim and walls are the `HALO` constants at the top. |
| `src/haloscene.js` | Halo World's picture, built in place of `SceneBuilder.build` for a ring: the baked maps (which wrap round), the ground in chunks, the walls, props split into sectors so the ones out of view are culled, and the minimap strip. The bending itself is in `gfx.js`. |
| `src/scene.js` | three.js side of the world: terrain mesh and its shader, structures, trees, grass and ground scatter, the baked terrain shadow, the minimap image, lights, chase camera. |
| `src/look.js` | The look of each stage: sky, sun, haze, ground and prop palettes, ambient particles. Start here to change colours. |
| `src/gfx.js` | The three patched materials everything is drawn with: `lit()` (cel shaded; `toon: false` for the ground, grass and masonry), `glow()` and `ink()` (the outline: a model's back faces pushed outward, added with `outline()`). Their shared uniforms (fog, terrain shadow, wind, noise texture) and reusable shader hooks. Also the `LITE` shader variant used by Minimal graphics, and Halo World's bend (`ringBend`): it is patched into three's own `project_vertex` and `worldpos_vertex` chunks, so every material bends its vertices (shadow casters included) and culling bends with it. With the ring off it does nothing. |
| `src/sculpt.js` | The sculptor. A model is a list of soft shapes (`ell`, `cap`, `rbox`, `rcyl`, `torus`, `tube`) that are blended into one skin, carved (`cut`), recoloured (`paint`) and given small separate pieces (`detail`), then meshed. Start here to change how models are made; the header lists every option. |
| `src/geo.js` | Model building around the sculptor: `part()` and `merge()` (parts made from the old primitives are sculpted too), `lathe()` for turned forms such as pots and plinths, `tris()` for hand-cut leaves. Cut crystals (`GEO.oct`, `GEO.tet`) stay faceted on purpose. |
| `src/sky.js` | Sky dome: gradient, sun, clouds, stars. |
| `src/post.js` | Frame pipeline: HDR multisampled scene target, bloom, tone mapping, grade, vignette, speed streaks, hurt edge. |
| `src/icons.js` | Inline SVG icons for weapons, tomes, items and the HUD. |
| `src/enemies.js` | Enemy types, pooled instances, instanced rendering, spawn director, the three bosses, the lancer's charge and the elite modifiers (`AFFIXES`). The director (`Director`, at the bottom) is where the threat level and the curves in `config.js` are applied: `minutes()` is its clock, `scale()` the health and damage multipliers, `update()` the spawn rate, the cap and the elites. |
| `src/toys.js` | The horde's models: eight wind-up toys built from plain boxes in one paint box of colours (`TOYS`, one function a creature). `buildToy(id, fine)` gives the geometry the horde draws; without `fine` it is the same toy with its edges left square, for Minimal graphics and the films' herds. The chest, the pots (clay piggy banks), the shrines, the old idol and the golden statue in `objects.js` are built from the same parts and colours (`kit`, `PAINT`, `solid`). Look at them with `node tools/photo.mjs enemies` and `node tools/photo.mjs props`. |
| `src/weapons.js` | The 36 auto-firing weapons, the weapon level-up roller and the evolutions (`EVOLUTIONS`: which tome, what changes; the behaviour sits in each weapon's `update` behind `w.evo`). The last thirteen are the loadout weapons, under a header of their own. |
| `src/abilities.js` | The hero abilities, one per character: what each does when used and while it runs. Arise also keeps its shadow soldiers here (`tick` moves them, `draw` shows them, `onKill` notes where enemies fell). An ability that holds on to something until pressed again (Anchor Line) has `release`, which gets the press first whatever the cooldown; `upkeep` runs every frame of a run, `gauge` puts a bar under the stamina bars (Aaron's steam, Coil's stomp stacks, Natter's health, Ruckus's Groove), and `spring` throws a hero on stilts back up off something (Trampoline). The header lists the hooks. |
| `src/meta.js` | What outlives a run: shards, the Workshop upgrades (`META_UPGRADES`), hero unlocks. Pure logic. |
| `src/seeded.js` | Seeded runs. Pure logic: seeds, the dice and maps a seed fixes (`seedDice`, `seedWorld`), the score (`SCORE`, `scoreOf`), challenge codes (`encodeChallenge`, `decodeChallenge`; the format is at the top) and the boards kept in the save. The game calls into it from `main.js` (search for `seeded`); the screen is in `ui.js` (`openSeeded`, `endSeeded`). |
| `src/combat.js` | Projectiles (yours and theirs) and ground zones (flames, mines, bomblets, boss shockwaves and blast circles). |
| `src/venom.js` | Poison, for Snik's Spit Darts, Hog Launch and Hog Toss. Pure logic: a dart leaves a dose that does its damage a little at a time; doses stack, up to `MAX` on one enemy, and each weapon or ability keeps its own, so the damage table credits the right one. |
| `src/objects.js` | Gems, gold, power-ups, chests, shrines, idol, peddler, pots, golden statues, the boss gate. |
| `src/data.js` | Rarities, characters (with their ability and how they unlock), their loadouts (`LOADOUTS`: the other way to play each hero, and `heroAs`, the hero played that way; which each hero is played in is kept in the save, `main.js`: `loadoutFor`, `setLoadout`), tomes, items, shrine boons, golden statue buffs (`STATUE_BUFFS`), stat math, XP curve. Start here to add a loadout. |
| `src/fx.js` | Immediate-mode instancing batch (and the models it draws: gems, coins, shots, the axe, arrows, clubs, speech bubbles and their letters, the trampoline, the fire hoop), particles, lightning, rings, damage numbers. |
| `src/playermodel.js` | Procedural hero rig and its pose logic. Also Coil's stilts (`springParts`, squashed as they take her weight, and her flip on a big launch) and Natter (`natterParts`: on Hush's arm, and a figure of his own in the world while he is out, `loose`), and Hush's swap to him (`swapped`: the copy of her left twirling away, and her spin out of a puff), and Ruckus's band (`drumParts`, `beaterParts`, `hatParts`, posed by `bandPose`: the beater, the drum and the cymbals on his back keep time with the model's `beat`, the band's clock). |
| `src/tusk.js` | Tusk, the boar Snik rides: body and saddle, head, tail and legs, each piece built round the joint it turns on, the glow over his tusks while he gores, and the crossbows he holds when Snik carries him (Boar Bearer). `playermodel.js` puts them together and moves them. |
| `src/stomp.js` | Coil's stomps (the `stomp` stat). Pure logic: `stomp(g)` runs every tick after the movement controller. Coming down on an enemy hurts it and bounces her off it (`underfoot`, `stompDamage`, `bounceOf`), builds her chain's stacks (`g.stompStacks`, which `damageMul` reads), sets a bloat off under her, and lets the trampoline throw her up without ending the chain. |
| `src/natter.js` | Hush's dummy, Natter (the `puppet` stat). Pure logic: Dash throws him or swaps her to him (`shift`), he flies, sticks to walls and sits where he lands (`stepNatter`), everything near him hunts him (`decoyOf`, read by `enemies.js` as `g.decoy`), and he takes hits, breaks and mends (`hurtNatter`). His state is `g.natter`; the top of the file lists it. |
| `src/thread.js` | Bobbin's thread (the `thread` stat). `stepThread(g, dt)` pays it out every frame and closes a loop when she crosses it; `pullTight` is what a loop does to what is inside (Drawstring uses it too), `drawThread` draws the stitches. Sizes and speeds are `THREAD` in `config.js`. |
| `src/seam.js` | Enemies sewn together by Needle & Thread. Pure logic: `sew` adds one to a seam, and `share`, called by `hitEnemy` for every blow on a sewn enemy, passes part of it to the rest. |
| `src/beat.js` | Ruckus's beat (the `beat`, `groove` and `swing` stats). Pure logic: `stepBeat(g, dt)` runs the band's clock every tick, at a tempo that makes a flat hop two beats (`periodOf`), and fades the Groove; `heard(g, type)` judges every move the movement controller makes against it and rings out a note for one on the beat (`ringOut`, which Drum Solo, Earworm and Cymbals use too). The clock runs for every hero: Earworm's songs and the Tome of Echoes keep time by it (`beatNo`). His state is `g.band`; the window, the stacks and the fade are `BEAT` in `config.js`. |
| `src/gore.js` | Tusk's charge, for Snik & Tusk (the `gore` stat). Pure logic: faster than 14 m/s the boar gores whatever is in a lane just ahead of him. `goring()` decides both the damage and the glow on his tusks (`playermodel.js`), so the two always agree. |
| `src/skins.js` | The heroes' skins (`SKINS`): what each is called, the colours it lays over the hero's own look, and the parts it adds to or takes off the figure, piece by piece (a skin names the piece and gets the hero's own parts to change). The header lists what a skin can set. Which skin each hero wears is kept in the save (`main.js`: `skinFor`, `setSkin`). Start here to add a skin. |
| `src/cine/` | The hero cutscenes ("films"), one file a hero in `src/cine/films`. `director.js` runs a film on the game's own renderer, camera, effects and sound and puts everything back after; `actor.js` is the cast, `set.js` and `looks.js` the stage and its light, `score.js` the music, `type.js` the lettering, `splash.js` the card at the end. `Game.playFilm` in `main.js` starts one. Its `README.md` is the guide to making one. |
| `src/gear.js` | What the hero wears for each weapon it holds, and where on the figure each piece hangs. |
| `src/ui.js` + `index.html` | HUD, minimap, the card tray, menus. CSS lives in `index.html`. |
| `src/audio.js` | WebAudio synthesised sound effects. |
| `src/input.js` | Keys, mouse, pointer lock, key bindings. The actions and their default keys are the `ACTIONS` table at the top; the player's own bindings are saved in `localStorage`. |
| `src/coop.js` | Co-op. Pure logic: hits on the partner's enemies, deaths, the boss's owner, down and revive, the portal count, leaving, and on Halo World the shrine one lap raises for both. The enemy mirroring itself (`snapshot`, `applySnapshot`, `updateRemote`) is in `enemies.js`. The messages are listed at the top. The game calls into it from `main.js` (search for `coop`). |
| `src/versus.js` | The lobby and link handling for every two-player mode, and the 1v1 modes. Pure logic: the lobby, the countdown, rounds and who wins them (`decide`), the Horde War meter and attacks (`WAR`, `ATTACKS`), who has a High Score Challenge (`decideScore`; the score itself is `scoreOf` in `seeded.js`), the rival's ghost, the shared dice (`Versus.dice`) and maps (craters, or rings when the host picks Halo World). The messages the two games exchange are listed at the top. The game calls into it from `main.js` (search for `versus.` and `vsMode`). |
| `src/net.js` | The link between two games: `RtcLink` (a WebRTC data channel; the two games find each other by a five letter match code through `Meet`, a meeting point on public MQTT brokers), `LocalLink` (two windows of one browser) and `loopbackPair()` (in memory, for the tests). |
| `src/util.js` | Small shared helpers with no three.js in them, so the pure-logic files run in node: `clamp`, `lerp`, the seeded random numbers (`mulberry32`, and `mixSeed` to give each use of one seed its own stream), the terrain's value noise (`makeNoise`), `SpatialHash` for "what is near this point", `fmtTime` and `weightedPick`. |
| `src/dev.js` | The dev toolkit: cheats, the panel, the readout, hotkeys and the `MEGALOCK.dev` console commands. Off unless the page is opened with `?dev`. See Dev toolkit below. |
| `src/main.js` | `Game`: run state, frame loop, hit/kill/hurt, level-ups and the queue of card offers (`offer`, `nextOffer`), shops, stage flow. The graphics levels are the `QUALITY` table at the top. |

### How a frame runs

`Game.frame` → `Game.step(dt)` → `Game.draw()`. `step` runs the movement controller at a fixed
120 Hz (`GAME.TICK`; air-strafe gain depends on tick rate, so it is never variable), then
`update(dt)` for everything else at frame rate, then `sync(dt)` pushes state into the scene.
Tests call `step` directly with the rAF loop stopped.

In a versus match each player simulates only their own stage. Ten times a second each game sends
the other a small message (position, health, level, kills, boss health; in a High Score Challenge
also the score, the stage and whether the run is over), and single messages for an attack sent
and for a round won or lost. `step` keeps the simulation running behind the pause
menu and the shop (`Game.simLive`), and a timer steps it while the page is hidden.

Co-op has no host simulation either. Each game runs the director and the AI for the enemies
hunting its own hero, exactly as in a solo run, and ten times a second sends the other a list of
those within 85 m of the partner (at most 150, nearest first). The other game shows them as
"remotes": real entries in `enemies.list`, so every weapon finds and hits them, moved by
`Enemies.updateRemote` and not by the AI. A hit on a remote is applied at once on the hitting
side and sent to the owner, which has the last word; numbers are rounded so that the hitting side
never thinks an enemy is weaker than it is. Hostile shots, warning circles and shockwaves are sent
across as they are made so that both players can be hit by them. The boss belongs to the host's
game.

### Dev toolkit

Open the game with `?dev` on the end of the address (`index.html?dev`). A pink DEV tag appears in
the corner and the keys below work. Without `?dev` there is no panel, no hotkey and no cheat: a
player never meets any of it.

| Key | What it does |
|---|---|
| ` (backquote) | The panel. During play it stops the game and frees the mouse. Press it again, press Close, or click the game to carry on. It also opens over the title screen and the menus. |
| F2 | The readout, top left during play: frame time with a graph of the last 120 frames, milliseconds spent simulating and drawing, draw calls and triangles, how many enemies, shots, ground effects, gems and coins are live, position, speed, move state, the map's seed, the stage clock and the difficulty multipliers. |
| F3 | God mode |
| F4 | Noclip: fly along the camera through anything. Jump rises, crouch sinks, dash is three times as fast. |
| F6 | Kill every ordinary enemy (they drop what they would) |
| F7 | Gain a level |
| F8 / F9 | Quarter speed / four times speed. The same key again goes back to normal. |

What the panel holds:

- **Cheats.** God mode, endless stamina, no ability cooldown, one-hit kills, no spawns, freeze
  enemies, noclip.
- **Time.** Game speed from 0.1× to 8×, step one frame at a time, move the stage clock a minute on
  or to ten seconds before the final swarm.
- **Hero.** Heal, +1 level (its cards go to the tray), +10 levels with a random card taken for each,
  gold, and Kill, which gets past god mode to test revives and the end screen.
- **Build.** Add or remove any weapon or tome, level them, give any item. Ready brings a weapon to
  level 7 with its tome so the next level-up offers the evolution; Evolve does it on the spot.
  The four weapon and four tome slots still apply.
- **Enemies.** Spawn any type in any number in front of the camera, as elites with a chosen
  modifier or as harmless dummies; summon or kill any of the three bosses; kill all; clear the field.
- **Pickups and objects.** Use any power-up, drop gems or coins, place a chest, shrine, idol,
  golden statue or the peddler in front of you.
- **World.** A new run as any hero (locked ones too, without unlocking them) on any stage, the
  practice course, move the current run to another stage, rebuild a stage from a seed, teleport to
  the start, the boss gate or the nearest chest or shrine, summon the boss, open the portal, win.
- **View.** The readout, outlines of every collision box, bounce pad and the edge of the map, and
  hiding the HUD for screenshots.
- **Save.** Shards, unlock every hero, export the save as JSON, import one, wipe it.

**Dev runs do not count.** A run that a cheat or a command has touched writes no records, pays no
shards and unlocks nothing, and its end screen says so. "Runs that used dev tools still count"
under Save turns that off, for testing the payout itself. The shard, unlock, import and wipe
buttons under Save do change the save: that is what they are for.

The toolkit remembers its switches in `localStorage` under `megalock.dev`, cheats included, so a
reload after `npm run build` comes back as you left it. The tag in the corner always lists what
is on. "Keep dev tools on in this browser" loads it without `?dev`; `MEGALOCK.dev.disable()`
switches everything off again. With the toolkit on, the page does not ask before closing mid-run.

Every button is also a method on `MEGALOCK.dev`. Each returns true if it did something and leaves
a line in `MEGALOCK.dev.msg` saying what:

```js
const d = MEGALOCK.dev;
d.enable();                                  // switch the toolkit on from the console, and keep it on
d.cheat('god'); d.cheat('noclip', true);     // flip a cheat, or set it
d.speed(0.25);                               // game speed
d.startAs('dusty', 2);                       // new run as Dusty on stage 3
d.levels(20, true);                          // 20 levels, random cards
d.weapon('frost'); d.ready('frost');         // add a weapon, bring it to the brink of evolving
d.tome('might', 5); d.item('twin', 3);       // tome levels, items
d.spawn('brute', 20, { elite: true, affix: 'warded' });
d.spawn('grub', 50, { passive: true });      // dummies
d.boss(2); d.killBoss(); d.killAll();
d.stage(1, 4242);                            // stage 2 built from seed 4242
d.tp('gate'); d.tp('chest'); d.tp(40, -12);  // teleport: a place, the nearest object of a type, or x and z
d.clock(590); d.die(); d.win();
```

How it is wired: `src/dev.js` is the whole toolkit, its stylesheet included. The game reads two
things from it, `game.cheats` and `game.timeScale` (search `main.js` and `enemies.js` for
`cheats.`), and everything else goes through methods the game already had. `tests/dev.test.mjs`
runs the commands against a stand-in game in node; `tools/devflow.py` drives the real panel.

The game instance itself is `window.MEGALOCK`, for anything the toolkit does not cover:

```js
const g = MEGALOCK;
g.run.boons.maxHp = 5000; g.applyStats(true);       // tank
g.gainXp(500);                                       // XP, with the hero's XP bonus applied
g.run.weapons[0].s.damage *= 10;                     // edit a weapon's numbers directly
g.settings.gfx = 1; g.settings.gfxAuto = false; g.applySettings();   // graphics level 0..3
```

Add `?nolock` to the URL to play without pointer lock (used by the headless tools). It combines
with `?dev` as `?dev&nolock`.

See `RESEARCH.md` for what the design is based on and `SHORTCOMINGS.md` for what is missing,
unverified or wrong.
