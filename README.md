# Sunset Sprint

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/longlixiao-ong/makefun-racing-game-20261202/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/longlixiao-ong/makefun-racing-game-20261202/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A complete three-lap top-down racing game, built for [make.fun's "Make the best racing game" bounty](https://make.fun/bounty/best-racing-game-20261202-2000) ($100 in USDC). No libraries, no network: one canvas, plain ES modules, and a WebAudio engine hum synthesized live.

## Play

Open `game/index.html` in a desktop browser (or `node serve.ts` and visit
http://localhost:8080).

- **↑ / W** accelerate, **↓ / S** brake and reverse, **← → / A D** steer
- **Space** or click to start, **P** pause, **R** race again, **M** mute

Three laps of the Sunset Loop against three rivals — Azure, Rosa and Sol —
from the back of the grid. Brake early for the hairpin, carry speed through
the sweeper, and mind the grass: it is slow. The finish line counts laps,
the clock counts everything, and the results screen shows the standings.

## Layout

- `game/index.html` — the page, one canvas
- `game/src/config.js` — every tuning number in one place
- `game/src/random.js` — seeded random for the scenery
- `game/src/track.js` — the Sunset Loop: spline, samples, curvature, progress
- `game/src/car.js` — arcade car physics: grip, drift, grass, soft walls
- `game/src/ai.js` — rival drivers and the screenshot autopilot
- `game/src/race.js` — screens, laps, positions, timing, results
- `game/src/input.js` — keyboard and mouse
- `game/src/audio.js` — synthesized engine, skid, beeps and fanfare
- `game/src/render.js` — the track, the cars, the HUD and every screen
- `game/src/shots.js` — staged screenshots, played by the real race
- `game/src/main.js` — boot and the fixed-step loop

`?seed=N` fixes the scenery. `?shot=start|race|corner|finish` stages a
screenshot scene from the real race and sets `window.__shotReady`.

## Build

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to `/output` and writes `/output/dossier.json` with the vendored
`vendor/makefun-game.ts` library:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see `LICENSE`.
