// Striker's Cup — browser glue: game loop, input actions, sounds, best
// result in localStorage, staged ?shot= scenes, and the __shotReady flag
// the screenshot driver waits for.
import { CANVAS, PITCH } from './config.js';
import { createMatch, startMatch, stepMatch, autopilotInput, controlledPlayer, passTo, tryShoot } from './logic.js';
import { render } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
const shotName = params.get('shot') || '';
const autopilot = params.get('autopilot') === '1';

const canvas = document.getElementById('game');
canvas.width = CANVAS.w;
canvas.height = CANVAS.h;
const ctx = canvas.getContext('2d');

const audio = createAudio();
const input = createInput(canvas);

let state = shotName ? stageShot(shotName, seed) : createMatch(seed);
state.paused = false;

// Best result from localStorage: the best (goal-difference, goals-for)
// full-time result the player has managed, shown on the HUD.
const BEST_KEY = 'strikers-cup-best';
function loadBest() {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function bestLabel(best) {
  if (!best) return null;
  return `${best.result} ${best.score} vs Azure`;
}
function recordBest() {
  if (state.winner !== 0) return; // only wins count as a best result
  const diff = state.score[0] - state.score[1];
  const best = loadBest();
  if (!best || diff > best.diff || (diff === best.diff && state.score[0] > best.gf)) {
    const next = { result: 'W', score: `${state.score[0]}–${state.score[1]}`, diff, gf: state.score[0] };
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable: the game still works */
    }
    state.best = bestLabel(next);
  }
}
state.best = bestLabel(loadBest());

// Sounds follow phase / possession transitions.
let prevPhase = state.phase;
let prevOwner = state.ball.owner;
function onTickSounds() {
  if (state.phase !== prevPhase) {
    if (state.phase === 'goal') audio.goal();
    if (state.phase === 'halftime') audio.whistle(false);
    if (state.phase === 'fulltime') {
      audio.whistle(true);
      recordBest();
    }
    if (state.phase === 'play' && prevPhase === 'title') audio.whistle(false);
    prevPhase = state.phase;
  }
  if (state.ball.owner !== prevOwner) {
    if (prevOwner !== -1 && state.ball.owner === -1) audio.kick();
    prevOwner = state.ball.owner;
  }
}

function handleClick(click) {
  audio.unlock();
  if (state.phase === 'title') {
    startMatch(state);
    audio.click();
    return;
  }
  if (state.phase === 'fulltime') {
    startMatch(state);
    audio.click();
    return;
  }
  if (state.phase !== 'play' || state.paused) return;
  const ctrl = controlledPlayer(state);
  if (!ctrl || state.ball.owner !== ctrl.id) return;
  // Click a teammate: pass to them. Click near the opposing goal: shoot.
  let mate = null;
  let md = Infinity;
  for (const p of state.players) {
    if (p.team !== 0 || p.id === ctrl.id) continue;
    const d = Math.hypot(p.x - click.x, p.y - click.y);
    if (d < md) {
      md = d;
      mate = p;
    }
  }
  if (mate && md < 55) {
    passTo(state, ctrl, mate.x, mate.y);
    audio.pass();
    return;
  }
  if (click.x > PITCH.w - 260) {
    tryShoot(state, ctrl, 1);
  }
}

function handleKeys() {
  const pressed = input.state.pressed;
  if (pressed.has('Enter')) {
    audio.unlock();
    if (state.phase === 'title' || state.phase === 'fulltime') {
      startMatch(state);
      audio.click();
    }
  }
  if (pressed.has('KeyP') && (state.phase === 'play' || state.paused)) {
    state.paused = !state.paused;
    audio.click();
  }
  if (pressed.has('KeyM')) {
    const muted = audio.toggleMute();
    state.message = muted ? 'Sound off' : 'Sound on';
    state.messageT = 1.2;
  }
  if (pressed.has('KeyR') && state.phase === 'fulltime') {
    startMatch(state);
    audio.click();
  }
  if (pressed.has('Tab') && state.phase === 'play') {
    // Manual switch: control the next outfield teammate.
    const mates = state.players.filter((p) => p.team === 0 && p.role !== 'GK');
    const i = mates.findIndex((p) => p.id === state.controlledId);
    const next = mates[(i + 1) % mates.length];
    state.controlledId = next.id;
    state.players.forEach((p) => (p.controlled = p.id === state.controlledId));
    audio.click();
  }
  pressed.clear();
}

// Fixed-step loop at 60 Hz so a match plays the same on any display.
let last = performance.now();
let acc = 0;
let frames = 0;
const STEP = 1000 / 60;

function frame(now) {
  requestAnimationFrame(frame);
  acc += Math.min(100, now - last);
  last = now;
  handleKeys();
  const click = input.state.clicked;
  if (click) {
    input.state.clicked = null;
    handleClick(click);
  }
  while (acc >= STEP) {
    acc -= STEP;
    if (!state.paused) {
      const frameInput = autopilot ? autopilotInput(state, 0) : input.poll();
      // Mouse pass/shoot already acted; keyboard pass/shoot are edge-ish
      // but holding the key repeats the kick only after its cooldown.
      stepMatch(state, frameInput, STEP / 1000);
      onTickSounds();
    }
  }
  render(ctx, state, now / 1000);
  frames++;
  if (shotName && frames >= 4 && !window.__shotReady) {
    window.__shotReady = true;
  }
}

// Test hooks for the CDP play-test driver.
window.__game = {
  get state() {
    return state;
  },
  start() {
    startMatch(state);
  },
  input: input.state,
  autopilotInput: (team) => autopilotInput(state, team),
};

requestAnimationFrame(frame);
