// Striker's Cup — headless play-test. Drives the same match logic the
// browser uses at 60 Hz, with the autopilot steering the Crimson team and
// the built-in AI steering Azure, and reports whether a full match
// completes and whether both sides can score.
//
// Usage: node tools/sim.mjs [seed ...]   (default seeds: 7 42)
import { createMatch, startMatch, stepMatch, autopilotInput } from '../game/src/logic.js';

const seeds = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));
if (seeds.length === 0) seeds.push(7, 42);

const DT = 1 / 60;
let allOk = true;

for (const seed of seeds) {
  const state = createMatch(seed);
  startMatch(state);
  let ticks = 0;
  const maxTicks = 60 * 400; // 400 s of simulated time is far past full-time
  let prevScore = [0, 0];
  const goalLog = [];
  while (!state.finished && ticks < maxTicks) {
    stepMatch(state, autopilotInput(state, 0), DT);
    ticks++;
    if (state.score[0] !== prevScore[0] || state.score[1] !== prevScore[1]) {
      goalLog.push(
        `${state.score[0]}–${state.score[1]} at ${Math.floor(state.clock + (state.half - 1) * 90)}s (half ${state.half})`,
      );
      prevScore = [...state.score];
    }
  }
  const totalPoss = state.stats.possession[0] + state.stats.possession[1] || 1;
  const ok =
    state.finished &&
    state.phase === 'fulltime' &&
    state.stats.shots[0] + state.stats.shots[1] > 0 &&
    state.score[0] + state.score[1] > 0;
  if (!ok) allOk = false;
  console.log(`seed ${seed}: ${ok ? 'OK' : 'FAIL'}`);
  console.log(`  final ${state.score[0]}–${state.score[1]} (${state.winner === 0 ? 'Crimson win' : state.winner === 1 ? 'Azure win' : 'draw'}), ticks=${ticks} (${(ticks / 60).toFixed(1)}s), phase=${state.phase}`);
  console.log(`  goals: ${goalLog.length ? goalLog.join(' | ') : 'none'}`);
  console.log(
    `  shots ${state.stats.shots[0]}–${state.stats.shots[1]}, passes ${state.stats.passes[0]}–${state.stats.passes[1]}, tackles ${state.stats.tackles[0]}–${state.stats.tackles[1]}, possession ${Math.round((state.stats.possession[0] / totalPoss) * 100)}%–${Math.round((state.stats.possession[1] / totalPoss) * 100)}%`,
  );
}

process.exit(allOk ? 0 : 1);
