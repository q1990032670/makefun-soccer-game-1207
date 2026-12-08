// Striker's Cup — deterministic staged scenes for screenshots and testing.
// ?shot=title|kickoff|attack|goal|end&seed=N renders one fixed moment;
// main.js sets window.__shotReady once the scene has been drawn.
import { MATCH, PITCH } from './config.js';
import { createMatch, resetKickoff, startMatch } from './logic.js';

const midY = PITCH.h / 2;

function place(state, id, x, y) {
  const p = state.players.find((q) => q.id === id);
  p.x = x;
  p.y = y;
  p.vx = 0;
  p.vy = 0;
}

// Team 0 ids are 0..4 (GK 0, DF 1-2, MF 3, FW 4); team 1 ids are 10..14.
export function stageShot(name, seed = 7) {
  const state = createMatch(seed);
  if (name === 'title') {
    return state; // fresh match sits on its title screen
  }
  if (name === 'kickoff') {
    startMatch(state);
    state.clock = 4;
    return state;
  }
  if (name === 'attack') {
    startMatch(state);
    state.half = 2;
    state.clock = 32; // scoreboard reads 62:32
    state.score = [1, 0];
    state.stats.shots = [4, 2];
    state.stats.passes = [31, 24];
    state.stats.possession = [95, 70];
    // Crimson on the attack: forward carrying the ball at the edge of the
    // Azure box, support runners up with him, Azure scrambling back.
    place(state, 4, 830, 300);
    place(state, 3, 700, 470);
    place(state, 1, 640, 190);
    place(state, 2, 560, 520);
    place(state, 0, 120, 340);
    place(state, 14, 800, 380);
    place(state, 13, 720, 250);
    place(state, 11, 880, 210);
    place(state, 12, 890, 500);
    place(state, 10, 1005, 330);
    state.ball.owner = 4;
    state.ball.lastTouch = 0;
    state.ball.x = 830 + 17;
    state.ball.y = 304;
    state.controlledId = 4;
    state.players.forEach((p) => (p.controlled = p.id === 4));
    state.message = '';
    state.messageT = 0;
    return state;
  }
  if (name === 'goal') {
    startMatch(state);
    state.half = 2;
    state.clock = 48; // 78:48
    state.score = [2, 1];
    state.stats.shots = [7, 5];
    state.stats.passes = [44, 38];
    state.stats.possession = [150, 130];
    state.phase = 'goal';
    state.phaseT = 0.9;
    state.goalFlash = { team: 0, text: 'GOAL! CRI 2 – 1 AZU' };
    state.message = 'GOAL! CRI 2 – 1 AZU';
    state.messageT = 2.6;
    // Ball in the back of the Azure net, scorer wheeling away, keeper beaten.
    state.ball.owner = -1;
    state.ball.x = PITCH.w - 8;
    state.ball.y = midY - 20;
    state.ball.vx = 0;
    state.ball.vy = 0;
    place(state, 4, 880, 260);
    place(state, 3, 820, 420);
    place(state, 10, 985, 400);
    place(state, 14, 930, 300);
    place(state, 11, 860, 180);
    return state;
  }
  if (name === 'end') {
    startMatch(state);
    state.half = 2;
    state.clock = MATCH.halfSeconds;
    state.phase = 'fulltime';
    state.finished = true;
    state.winner = 0;
    state.score = [3, 2];
    state.stats.shots = [11, 8];
    state.stats.passes = [62, 55];
    state.stats.tackles = [9, 7];
    state.stats.possession = [108, 72];
    state.ball.owner = -1;
    state.ball.x = PITCH.w / 2;
    state.ball.y = midY;
    return state;
  }
  return state;
}

export function listShots() {
  return ['title', 'kickoff', 'attack', 'goal', 'end'];
}
