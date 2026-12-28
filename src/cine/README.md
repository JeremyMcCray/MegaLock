# Making a hero film

A hero film is a short reveal trailer, 11 to 21 seconds, in the way a fighting game shows off a
newcomer: a cold open, an entrance, the hero's signature against the horde, and a freeze on a
splash card with their name and a line. It plays from the Watch button on the title screen, on the
game's own renderer, models, effects and sound. Nothing is recorded and nothing is loaded: a film is
one file, `films/<id>.js`, listed in `films/index.js`.

## Where things are

Read these before writing; each file's header and doc comments are its manual.

| File | What it gives a film |
| --- | --- |
| `director.js` | what a film is, how time works, and `s`, the object every function of a film is given |
| `actor.js` | `Actor` (heroes: states, poses, hands, looks), `Mob` (creatures), `Boss` |
| `kit.js` | easing, `key` frames, `path`, `span`, `arc`, `hop`, `wob`, `stepped`, headings |
| `set.js`, `looks.js` | where it is shot, and its light: `mood`, `sunAt`, `MOODS` (void, white, night, sunset) |
| `type.js` | `s.ink` (in front) and `s.back` (behind): flat shapes and lettering, in units of a hundredth of the screen's height, (0, 0) in the middle, + up |
| `score.js` | the music: instruments (`TONES`), drums (`HITS`), `seq`, `drums`, `riser`, `swell`, `air` |
| `splash.js` | the card the film ends on, and every option it takes |
| `films/zip.js` | a finished film, to see how it all goes together. It shows how, not what: no two films should share a shape |

From the rest of the game: the hero's entry in `../data.js`; `../playermodel.js` for its body, its
props and its own moves (`build` and `update` do the hero's special parts; `actor.pm` reaches them);
`../skins.js` for its other skins; `../fx.js` for effects (`s.fx.burst puff dust bolt ring slash
number`, and `s.batch.add(kind, ...)` for any kind given to `def()`); `../weapons.js` and
`../abilities.js` to see how its weapon and ability are drawn; `../audio.js` for `s.sfx` names (`DEFS`);
`../geo.js` for building props (`P`, `T`, `part`, `GEO`).

## Tools

```
node tools/film.mjs <id>                                 the whole film on one sheet
node tools/film.mjs <id> --shot 2                        one shot, closer together ('splash' is the card)
node tools/film.mjs <id> --shot 2 --from 0.4 --to 0.9 --frames 8
node tools/film.mjs <id> --shot 2 --at 0.45              one frame, large
node tools/film.mjs <id> --skin <skin>                   in another skin
node tools/film.mjs check <id>                           does it hold up?
node tools/photo.mjs hero:<id> --view all                the hero by itself
```

Each prints the picture's path: open it and look. The picture is close to the game's: everything
placed, posed, framed or lettered is exact, but blades of grass (knee high, on verdant ground outside
paths), motes and wind are left out, and glows bloom a little more in the game. You cannot hear the
music here, so write it by the rules below.

`check` plays the film at several frame rates and in every skin, and fails on: errors, numbers that
are not numbers, a length outside 11 to 21 s, a card under 3.6 or over 6 s, more than three flashes
in a second (an `impact` counts as two), a hero in the picture for under 40% of the film before the
card, over 900,000 triangles, over 48 notes at once, unknown sounds, and over 5 ms a frame.

## How to make a good one

**One idea.** A film is a little story with a joke or a thrill in it that only this hero could star
in. Set it up, twist it, pay it off on the card. If another hero could be swapped in, start again.

**Shape.** Four to seven shots and the card. Something odd or beautiful in the first second. Hold
the hero back (a hand, a shoe, a shadow, a sound), then give them an entrance. One big moment, about
two thirds through, that is the largest thing in the film. A breath of quiet before it or just after.
End the last shot on an action that the card's pose completes.

**The lens.** Every shot has a reason for where the lens is: low makes them big, high makes them
alone, long (`fov` 18 to 28) is grand and flat, wide (55 to 75) is fast and close. Change size at
every cut (wide, close, wide). Keep the lens moving a little (`s.cam.hand`, a slow push), and never
let it drift with no purpose. Keep the hero's face readable at least twice, large, lit from ahead and
to one side: use `s.sunFrom`. Mind the bars: 7 units at the top and bottom of the screen are black.
Follow the 180 degree line within a scene, so left stays left.

**Acting.** Anticipation, action, follow-through: draw back before going, overshoot, settle. Pose in
silhouettes that read as a black shape. Offset the parts (hips, then chest, then arm, then head).
Hold a good pose long enough to be seen: 0.3 s or more. Heads lead turns. Give the creatures parts
too: they stare, flinch, look at each other, look at the lens.

**Weight.** `s.hold` for 0.05 to 0.12 s on a blow, `s.cam.shake`, dust from feet, debris, a slow-motion
beat (`s.slow = 0.2`) straight after the biggest hit. Save `s.impact` for one or two moments in the film.

**Colour.** Choose three colours for the film and stay with them; the card uses the same ones. The
hero must stand out from the ground behind: if it does not, change the light or the ground.

**Music.** It is most of the feeling. Set shot lengths in beats and cut on them. Keep to one key and a
genre that belongs to the hero; give it a bass line, a rhythm and one tune short enough to hum; leave
silence before the big moment; let the card land on the first beat of a bar with a cadence that ends.
Loudness: about 1 for a lead or a kick, 0.5 to 0.7 for what sits behind. Chords of three notes at
most on a loud instrument. Everything original: no tune anyone would know. Sound follows picture:
every blow, step and cut has something under it (`s.sfx`, `s.hit`, or in the score).

**Lettering.** Sparingly: a word slammed on a beat, a sign, a title. It must be readable for as long
as it takes to read. British English.

**The card.** The pose is what people remember: a clear diagonal, hands doing something, the hero's
own prop, the face to the lens. Nothing important behind the words. Check it in every skin.

**Everyone.** Suitable for all ages: creatures pop, nobody bleeds. Nothing copied from any film,
game, comic or song: a genre may be loved, but not quoted.

## Tall films, for YouTube Shorts

`shorts/<id>.js` holds a film made for a phone held upright: 9 wide to 16 high. It is not in the game
(no button plays it, and `game.js` does not carry it): `python tools/short.py <id>` plays it in a
real browser and writes a video, 1080 by 1920, with its sound. It is written like any other film, with
`tall: true`, and everything above holds, with these differences. Preview it with
`node tools/film.mjs shorts/<id>` (every option works) and `check shorts/<id>`.

**The frame.** The screen is 100 units high and only 56 wide: `s.ink.w` is 28, so x runs from -28 to 28
and y from -50 to 50. The engine opens the lens in a narrow window, to keep some of the width: here a
`fov` takes in 1.7 times what it says (30 is really 49, 50 is 77), so ask for less than you want. Even so
there is little room to each side: a figure that fills the height has space for its arms and not much more. Two figures side by side do
not fit unless they are small; put them one above the other, or one behind the other.

**Use the height.** Things that fall, climb, tower, drop, stack up, loom over, rise from below. A foot in
the foreground and a peak at the top of the frame. A tall film that would be as good in a wide window has
missed its chance.

**Keep clear.** YouTube lays its own things over the picture: the title and the channel over the lowest fifth
(y under -30), a column of buttons down the right (x over 21, from y = 5 down to -35), icons along the top
(y over 42). The picture runs behind all of it, but no words, faces or jokes go there.

**The first second is the film.** People flick past. The very first frame must already be a picture worth
stopping for, with something moving in it: no fade in, no empty landscape, no waiting. (There is no dark at
either end of a tall film, no bars, and no word about skipping.)

**It loops.** When it ends it starts again at once, so cut the last frame to the first as you would any two
shots: the best ones go round so that nobody sees the join. The music ends on the card in time for the first
note to come round again.

**With the sound off.** Many watch in silence: the story must be plain from the picture alone. A word or two
slammed on a beat helps, large and in the middle.

**The card.** `splash.tall: { name, hero, tag }` says how high the name, the hero and the line stand
(splash.js); the name fills the width at the top, and the hero stands under it.

## Rules of the engine worth knowing

- `play()` sets things outright from `t`, so that a film is the same at any frame rate. Use `dt` only
  for what fades (`1 - Math.exp(-k * dt)`), and `s.rnd()` only for sparks and in `build`.
- State kept between frames (a flag, a creature thrown) must be reset in the shot's `start()`: a film
  can be played again and again.
- `s.only(...)` at the top of every `start()`: whatever is not named is hidden.
- `hero.place()` then `pose()` then `settle()` in `start()`, or the hero is seen moving into place.
- `hero.auto = true` makes a hero that moves run in step; `false` slides them with the legs you pose.
  Hands, looks, `auto`, `state`, `scale`, `flip`, `attach` and `onPose` stay as they were at a cut: reset them.
- To put something in a hand, place it in `after()`, from `hero.point('foreL', [0, -0.29, 0])`.
- A prop's parts keep their edges; `smooth: true` melts them together.
- The set is level (y = 0) out to `flat` metres (36) from the middle: stage everything there. In
  shots seen from far off, remember that the land beyond is hills and trees.
- `set: { near: 1.5 }` clears the grass that close to the lens, for a lens near the ground.
- A creature with `walk` set is kept on the ground: set it to 0 to hold one in the air.
- `s.back` is drawn only where nothing else is: turn off `s.scenery(false)` for a flat-colour shot.
- Bright flat colour on `s.back` glows in the game (much less in the preview) and bleaches whoever
  stands in front: lower `s.grade.bloom` in that shot, or give the film's look a higher threshold.
- Names of your own on `s` must not be the director's (`check` lists any clash).
- Make props and creatures in `build()`, not in shots.
