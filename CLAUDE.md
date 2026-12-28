# MegaLock: notes for agents

A browser horde-survival roguelike in three.js. `README.md` is the full guide (Play, Develop, Layout,
Dev toolkit, Toolkit for agents); this file is what to reach for first.

## Build and test

- `src/` is the code. `game.js` is a build product that is checked in: after any change under `src/`,
  run `npm run build`.
- `npm test` runs every check in node (no browser): over a thousand, in about ten seconds.
- The Python tools (`tools/*.py`) drive a real browser on the graphics card. Ask before running them.
  Check what you can in node first.

## See and check your work without a browser

```
node tools/photo.mjs hero:<id> --view all                 # look at a hero (or enemy:, boss:, prop:, gear:, fx:)
node tools/photo.mjs hero:<id> --pose run,slide,dash      # in motion; --frames 8 --every 0.05 for a strip
node tools/photo.mjs heroes --view front --same-scale     # beside everyone else
node tools/hero.mjs check <id>                            # wired in everywhere? each failure says where to fix it
node tools/hero.mjs sim <id> <other id> --secs 180        # a bot plays them: damage, kills, hits taken, errors
node tools/hero.mjs stats <id>                            # the stat sheet beside the field's average
node tools/film.mjs <id> [--shot N] [--at 0.45]           # the hero's cutscene as a contact sheet, or frames of it
node tools/film.mjs check <id>                            # does the cutscene hold up?
```

`photo.mjs` prints the PNG's path last: open it to look. Pictures are a software render in the
game's style, close to the game but not the game's shaders. A change to shaders or lighting still
needs the real browser.

## Making things

- **A new hero**: `node tools/hero.mjs new <id> --name "Name" --like <hero> --weapon <weapon>` prints
  the code and where each piece goes; `--write` puts it in place. Then follow the list it prints,
  and finish when `node tools/hero.mjs check <id>` passes.
- **A hero's cutscene** (`src/cine/films/<id>.js`): `src/cine/README.md` is the guide. A new hero needs
  one, listed in `films/index.js` (`tests/cine.test.mjs` fails without it). They play only from the
  Watch button on the title screen.
- **A YouTube Short** (`src/cine/shorts/<id>.js`): a tall film, see "Tall films" in `src/cine/README.md`.
  Preview with `node tools/film.mjs shorts/<id>`; `python tools/short.py <id>` makes the video (it uses
  the graphics card: ask first).
- **A new test file**: `node tools/newtest.mjs <name> [--hero id]` writes a passing template on the
  shared stand-in game (`tools/lib/headless.mjs`: `makeGame`, `Bot`, `suite`) and adds it to `npm test`.
- **Budgets**: heroes have a triangle budget in `tests/art.test.mjs` (`HERO_TRIS`, `TRIS_OF`). Ask
  before raising one, and show the options side by side with `photo.mjs`.

## Conventions

- Comments and UI text are plain British English, written for someone reading the code cold.
- The user may run several sessions in this folder at once and commits themselves. Don't commit,
  and don't rebuild `game.js` over someone else's work in progress.
