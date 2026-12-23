# Ember Coast Kart

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/mohsen2706/ember-coast-kart/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/mohsen2706/ember-coast-kart/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

An original, offline arcade kart racer built for the make.fun bounty
`best-kart-racer-game-20261222-1600` ("Make the best kart racer game") on
[make.fun](https://make.fun).

Six karts, three laps around a coastal circuit with a dirt shortcut across
the north-west hairpin. Drift with intent, charge a mini-turbo, grab item
boxes for comeback tools, and cross the finish first.

## Play

Serve the `game/` folder with any static HTTP server and open it in a
desktop browser — no build step, no network requests, no dependencies:

```sh
npx serve game        # or: python3 -m http.server -d game
```

| Action | Keys |
| --- | --- |
| Accelerate / brake-reverse | `W`/`S` or `↑`/`↓` |
| Steer | `A`/`D` or `←`/`→` |
| Drift (hold, then release for a mini-turbo) | `Shift` or `Space` |
| Use item | `E` or `Enter` |
| Start / restart | `Enter` / `R` |
| Mute | `M` |

## The race

- **You are Sol** (yellow) against five rivals — Vex, Mira, Kip, Noor and
  Bram — each with their own colour, racing line, braking nerve and mild
  rubber-banding so the pack stays honest.
- **Drifting** swings the nose while the velocity stays honest; holding it
  charges blue, then amber sparks, and releasing fires a mini-turbo.
- **Items** come from the teal `?` boxes and roll from a position-weighted
  table, so last place gets the strong stuff: Ember Turbo, a homing Tide
  Shell that spins its target exactly once, a Pebble Trap, and a Sun
  Shield that eats one hit.
- **The shortcut** is a dirt chord across the hairpin: shorter than the
  loop, slower than asphalt. Grass is slower still.
- Boost pads, a live minimap, lap counter, race clock, final standings and
  procedural Web Audio (engine, beeps, chimes, fanfare) round it out.

## Structure

```
main.ts               entrypoint: copies game/ + screenshots/, writes dossier.json
vendor/makefun-game.ts  the kit's dossier library, unchanged
game/index.html       page shell
game/styles.css       page backdrop and canvas framing
game/src/config.js    race rules, kart tuning, racers, item table, palette
game/src/track.js     spline circuit, surfaces, shortcut, pads, decorations
game/src/physics.js   arcade kart model, drift charging, kart contact
game/src/items.js     item rolls, shells, traps, shields
game/src/ai.js        rival drivers: racing line, braking, item timing
game/src/audio.js     procedural Web Audio, no audio files
game/src/render.js    pre-rendered circuit, karts, HUD, minimap, standings
game/src/main.js      input, fixed-step loop, laps/positions, pose hooks
tests/core.test.mjs   headless tests for geometry, physics and items
screenshots/          1-grid, 2-race, 3-item, 4-finish (real renders)
```

Screenshot poses: open `game/index.html?pose=grid|race|item|finish`.

## Verify

```sh
node --test tests/core.test.mjs
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed; all art, names and sounds are original and drawn in code.
