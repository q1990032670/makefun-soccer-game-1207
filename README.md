[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/q1990032670/makefun-soccer-game-1207/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/q1990032670/makefun-soccer-game-1207/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

# Striker's Cup — 5-a-side soccer

A complete, original soccer game that plays offline in a desktop browser:
Crimson Strikers vs Azure Rovers, 5-a-side on a top-down pitch, two 90-second
halves, and a cup to win. No libraries, no network requests — just Canvas 2D,
plain JavaScript, and synthesised WebAudio sound.

You control the ringed Crimson player and the game auto-switches control to
the teammate nearest the ball; your AI teammates hold formation, make runs,
and chase loose balls, while Azure's AI dribbles, passes, shoots, tackles,
and its keeper positions and dives to make saves. Real match rules are in:
friction and post bounces, throw-ins, corners and goal kicks, keeper saves,
half-time, full-time, and a restart. The HUD shows the score, clock, shots,
and a live possession bar; your best winning result is remembered in
localStorage.

## Run it

```sh
node serve.ts
# open http://localhost:8080 — or just open game/index.html in Chrome
```

## How to play

- **Move:** WASD or arrow keys. **Sprint:** Shift.
- **Pass:** X (to the best-placed teammate) or click a teammate.
- **Shoot:** Space, or click near the opposing goal.
- **Switch player:** Tab. **Pause:** P. **Mute:** M. **Restart at full-time:** R.
- **Deterministic scenes:** `?shot=title|kickoff|attack|goal|end&seed=7`
  renders one fixed moment; `?autopilot=1` lets the AI play your team.
- **Headless play-test:** `node tools/sim.mjs 7 42` drives the same match
  logic at 60 Hz in Node and reports full-match results per seed.

## Files

- `game/index.html` + `game/src/*.js` — the game (logic, rendering, input,
  audio, staged screenshot scenes). `game/src/logic.js` is pure: no DOM,
  so the Node sim and the browser run the same match.
- `main.ts` — the entry program: copies `game/` and `screenshots/` to
  `/output` and writes `/output/dossier.json`.
- `serve.ts` — tiny static server for local play.
- `shots.json` — the four screenshot scenes.
- `tools/sim.mjs` — headless 60 Hz play-test.

<sub>Entered on [make.fun](https://make.fun/?ref=d5a50dzy&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
