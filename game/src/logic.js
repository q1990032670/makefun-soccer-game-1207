// Striker's Cup — pure match logic. No DOM, no canvas, no audio in here:
// the browser glue (main.js) and the headless sim both drive this module
// at 60 Hz through createMatch() + stepMatch(), which keeps the two honest.
import { FORMATION, MATCH, PITCH, TEAMS } from './config.js';
import { makeRng } from './random.js';

export const PHASES = ['title', 'play', 'goal', 'restart', 'halftime', 'fulltime'];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const midY = PITCH.h / 2;
const mouthTop = midY - PITCH.goalMouth / 2;
const mouthBot = midY + PITCH.goalMouth / 2;

function formationSpot(team, roleIndex, attacking) {
  const f = FORMATION[roleIndex];
  const x = attacking ? f.x * PITCH.w : (1 - f.x) * PITCH.w;
  return { x, y: f.y * PITCH.h };
}

export function createMatch(seed = 7) {
  const rng = makeRng(seed);
  const players = [];
  for (let team = 0; team < 2; team++) {
    const attackingRight = TEAMS[team].attackDir === 1;
    for (let i = 0; i < MATCH.playersPerTeam; i++) {
      const spot = formationSpot(team, i, attackingRight);
      players.push({
        id: team * 10 + i,
        team,
        role: FORMATION[i].role,
        num: i + 1,
        x: spot.x,
        y: spot.y,
        vx: 0,
        vy: 0,
        face: TEAMS[team].attackDir,
        home: spot,
        speed: FORMATION[i].role === 'GK' ? MATCH.keeperSpeed : MATCH.outfieldSpeed,
        controlled: false,
        kickCooldown: 0,
        tackleCd: 0,
      });
    }
  }
  const state = {
    seed,
    rng,
    phase: 'title',
    phaseT: 0, // seconds spent in the current phase
    half: 1,
    clock: 0, // seconds played (resets each half)
    score: [0, 0],
    players,
    ball: { x: PITCH.w / 2, y: midY, vx: 0, vy: 0, owner: -1, lastTouch: 0 },
    controlledId: 4, // player 4 (forward) starts under control
    stats: {
      shots: [0, 0],
      goals: [0, 0],
      possession: [0, 0], // seconds each team held the ball
      passes: [0, 0],
      tackles: [0, 0],
    },
    tackleCooldown: 0,
    goalFlash: null, // { team, text } shown while phase === 'goal'
    restart: null, // { kind, team, x, y } while phase === 'restart'
    passTarget: -1, // player id the last pass was aimed at (-1: none)
    message: '',
    messageT: 0,
    events: [], // { t, kind, text } — a running match log for the HUD
    finished: false,
    winner: -1,
    best: null, // filled by the browser glue from localStorage
  };
  resetKickoff(state, 0);
  return state;
}

function logEvent(state, kind, text) {
  state.events.push({ t: state.clock + (state.half - 1) * MATCH.halfSeconds, kind, text });
  if (state.events.length > 40) state.events.shift();
}

function setMessage(state, text, seconds = 2.2) {
  state.message = text;
  state.messageT = seconds;
}

// Put everyone back on their formation spots and give the named team kick-off.
export function resetKickoff(state, team) {
  for (const p of state.players) {
    const spot = formationSpot(p.team, p.num - 1, TEAMS[p.team].attackDir === 1);
    p.x = spot.x;
    p.y = spot.y;
    p.vx = 0;
    p.vy = 0;
    p.home = spot;
    p.kickCooldown = 0;
  }
  // The kick-off taker is the forward of the team with the ball.
  const taker = state.players.find((p) => p.team === team && p.role === 'FW');
  taker.x = PITCH.w / 2 - TEAMS[team].attackDir * 26;
  taker.y = midY;
  state.ball.x = PITCH.w / 2;
  state.ball.y = midY;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.owner = taker.id;
  state.ball.lastTouch = team;
  state.controlledId = team === 0 ? taker.id : 4;
  state.players.forEach((p) => (p.controlled = p.id === state.controlledId));
  state.tackleCooldown = 0;
}

export function controlledPlayer(state) {
  return state.players.find((p) => p.id === state.controlledId);
}

export function playerById(state, id) {
  return state.players.find((p) => p.id === id);
}

// The player team's controlled player switches to the outfield teammate
// nearest the ball whenever possession changes hands or the ball goes loose.
function autoSwitch(state) {
  const ball = state.ball;
  let best = null;
  let bestD = Infinity;
  for (const p of state.players) {
    if (p.team !== 0 || p.role === 'GK') continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (best && best.id !== state.controlledId) {
    state.controlledId = best.id;
    state.players.forEach((p) => (p.controlled = p.id === state.controlledId));
  }
}

function goalX(team) {
  // The x of the goal line the given team attacks.
  return TEAMS[team].attackDir === 1 ? PITCH.w : 0;
}

function opponentGoalY(state, team) {
  // Aim at the far corner from the opposing keeper.
  const keeper = state.players.find((p) => p.team !== team && p.role === 'GK');
  const gx = goalX(team);
  const targetY = keeper.y < midY ? mouthBot - 18 : mouthTop + 18;
  return { x: gx, y: targetY };
}

function kickBall(state, player, tx, ty, speed) {
  const dx = tx - state.ball.x;
  const dy = ty - state.ball.y;
  const len = Math.hypot(dx, dy) || 1;
  state.ball.vx = (dx / len) * speed;
  state.ball.vy = (dy / len) * speed;
  state.ball.owner = -1;
  state.ball.lastTouch = player.team;
  state.passTarget = -1;
  player.kickCooldown = 0.35;
}

export function passTo(state, player, tx, ty) {
  kickBall(state, player, tx, ty, MATCH.passSpeed);
  // The teammate nearest the target point runs to meet the pass.
  let best = null;
  let bd = Infinity;
  for (const mate of state.players) {
    if (mate.team !== player.team || mate.id === player.id) continue;
    const d = dist(mate.x, mate.y, tx, ty);
    if (d < bd) {
      bd = d;
      best = mate;
    }
  }
  if (best) state.passTarget = best.id;
  state.stats.passes[player.team]++;
  return true;
}

export function tryPass(state, player) {
  // Pick the teammate furthest upfield who is also reasonably open.
  // If nobody is open, keep the ball: a pass into coverage is a turnover.
  let best = null;
  let bestScore = -Infinity;
  let bestOpenness = 0;
  const dir = TEAMS[player.team].attackDir;
  for (const mate of state.players) {
    if (mate.team !== player.team || mate.id === player.id) continue;
    const forward = (mate.x - player.x) * dir;
    let openness = Infinity;
    for (const opp of state.players) {
      if (opp.team === player.team) continue;
      openness = Math.min(openness, dist(mate.x, mate.y, opp.x, opp.y));
    }
    const score = forward * 1.4 + openness * 0.9 + state.rng() * 30;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
      bestOpenness = openness;
    }
  }
  if (!best) return false;
  // Lead the receiver slightly in the direction they are running.
  const lead = 0.22;
  kickBall(state, player, best.x + best.vx * lead, best.y + best.vy * lead, MATCH.passSpeed);
  state.passTarget = best.id;
  state.stats.passes[player.team]++;
  return true;
}

export function tryShoot(state, player, power = 1) {
  const target = opponentGoalY(state, player.team);
  // Even a good striker misses: the aim error sends a share of shots wide
  // of the mouth (and out for a goal kick) instead of on target.
  target.y += (state.rng() - 0.5) * 110;
  kickBall(state, player, target.x, target.y, MATCH.shootSpeed * (0.82 + 0.18 * power));
  state.stats.shots[player.team]++;
  return true;
}

function moveToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const len = Math.hypot(dx, dy);
  if (len < 2) {
    p.vx = 0;
    p.vy = 0;
    return;
  }
  p.vx = (dx / len) * speed;
  p.vy = (dy / len) * speed;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.face = p.vx !== 0 ? Math.sign(p.vx) : p.face;
}

// --- AI ---------------------------------------------------------------------

function aiMove(state, p, dt) {
  const ball = state.ball;
  const dir = TEAMS[p.team].attackDir;
  const teamHasBall = ball.owner !== -1 && playerById(state, ball.owner)?.team === p.team;
  const iAmCarrier = ball.owner === p.id;

  if (iAmCarrier) {
    // Dribble upfield, steering around the nearest opponent.
    const gx = goalX(p.team);
    let tx = gx;
    let ty = midY + (state.rng() - 0.5) * 220;
    let nearest = null;
    let nd = Infinity;
    for (const o of state.players) {
      if (o.team === p.team) continue;
      const d = dist(p.x, p.y, o.x, o.y);
      if (d < nd) {
        nd = d;
        nearest = o;
      }
    }
    if (nearest && nd < 90) {
      // Swerve away from the marker.
      ty = p.y + (p.y < nearest.y ? -70 : 70);
    }
    // Shoot when in range, pass when crowded.
    const goalDist = Math.abs(gx - p.x);
    if (goalDist < 250 && Math.abs(p.y - midY) < 200) {
      if (state.rng() < 0.022) tryShoot(state, p, 0.85 + state.rng() * 0.3);
    } else if (nearest && nd < 55 && state.rng() < 0.06) {
      tryPass(state, p);
    }
    moveToward(p, tx, ty, p.speed * 0.88, dt);
    return;
  }

  if (p.role === 'GK') {
    // Shuffle along the goalmouth line between ball and goal centre,
    // coming out a little when the ball is close.
    const myGoalX = goalX(p.team) === 0 ? 26 : PITCH.w - 26;
    const ballNear = Math.abs(ball.x - myGoalX) < 330;
    const anchorX = ballNear ? myGoalX + (ball.x - myGoalX) * 0.3 : myGoalX;
    const anchorY = clamp(midY + (ball.y - midY) * 0.45, mouthTop + 8, mouthBot - 8);
    moveToward(p, anchorX, anchorY, p.speed, dt);
    return;
  }

  if (ball.owner === -1 && state.passTarget === p.id) {
    // I am the pass receiver: run to meet the ball.
    moveToward(p, ball.x, ball.y, p.speed * 1.05, dt);
    return;
  }

  const isClosestChaser =
    teamHasBall === false &&
    p ===
      state.players
        .filter((q) => q.team === p.team && q.role !== 'GK')
        .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y))[0];

  if (isClosestChaser) {
    // Chase the ball carrier (or the loose ball).
    const speed = p.speed * 1.02;
    moveToward(p, ball.x, ball.y, speed, dt);
    return;
  }

  // Everyone else: hold a formation spot shifted toward the ball, and
  // push upfield when our team has it.
  const shift = teamHasBall ? dir * 70 : dir * -10;
  const anchorX = clamp(p.home.x + shift + (ball.x - PITCH.w / 2) * 0.14, 30, PITCH.w - 30);
  const anchorY = clamp(p.home.y + (ball.y - midY) * 0.22, 30, PITCH.h - 30);
  moveToward(p, anchorX, anchorY, p.speed * 0.85, dt);
}

// --- Autopilot (drives the controlled player; the sim uses it for both teams)

export function autopilotInput(state, team) {
  // The active player for a team: whoever carries the ball, else the
  // outfield player nearest it. (For the human team in the browser this is
  // the controlled player; the sim drives both teams this way.)
  const carrier = state.players.find((q) => q.id === state.ball.owner);
  let p = null;
  if (carrier && carrier.team === team) {
    p = carrier;
  } else if (team === 0) {
    p = controlledPlayer(state);
  } else {
    let bd = Infinity;
    for (const q of state.players) {
      if (q.team !== team || q.role === 'GK') continue;
      const d = Math.hypot(q.x - state.ball.x, q.y - state.ball.y);
      if (d < bd) {
        bd = d;
        p = q;
      }
    }
  }
  const input = { mx: 0, my: 0, pass: false, shoot: false, sprint: false };
  if (!p || state.phase !== 'play') return input;
  const ball = state.ball;
  const dir = TEAMS[team].attackDir;
  if (carrier && carrier.id === p.id) {
    // I have it: dribble at goal, shoot in range, pass if crowded.
    const gx = goalX(team);
    const goalDist = Math.abs(gx - p.x);
    let nearest = Infinity;
    let nearestOpp = null;
    for (const o of state.players) {
      if (o.team === team) continue;
      const d = dist(p.x, p.y, o.x, o.y);
      if (d < nearest) {
        nearest = d;
        nearestOpp = o;
      }
    }
    input.mx = dir;
    // Swerve away from the nearest marker instead of running into them.
    input.my =
      nearestOpp && nearest < 90
        ? clamp((p.y - nearestOpp.y) / 60, -1, 1)
        : clamp((midY - p.y) / 200, -1, 1) * 0.7;
    input.sprint = goalDist > 320 && nearest > 90;
    if (goalDist < 250 && Math.abs(p.y - midY) < 200) input.shoot = true;
    if (nearest < 38 && goalDist > 260) input.pass = true;
  } else if (ball.owner === -1) {
    input.mx = clamp((ball.x - p.x) / 120, -1, 1);
    input.my = clamp((ball.y - p.y) / 120, -1, 1);
    input.sprint = true;
  } else if (carrier.team !== team) {
    // Defending: close down the carrier.
    input.mx = clamp((carrier.x - p.x) / 120, -1, 1);
    input.my = clamp((carrier.y - p.y) / 120, -1, 1);
    input.sprint = true;
  } else {
    // Teammate has it: make a forward run.
    input.mx = dir * 0.7;
    input.my = clamp((p.home.y - p.y) / 150, -1, 1);
  }
  return input;
}

// --- Ball physics, goals, restarts ------------------------------------------

function bounceOffPosts(state) {
  const ball = state.ball;
  for (const gx of [0, PITCH.w]) {
    for (const py of [mouthTop, mouthBot]) {
      const d = dist(ball.x, ball.y, gx, py);
      if (d < MATCH.ballRadius + PITCH.postRadius && d > 0) {
        const nx = (ball.x - gx) / d;
        const ny = (ball.y - py) / d;
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * nx;
          ball.vy -= 2 * dot * ny;
          ball.vx *= 0.82;
          ball.vy *= 0.82;
          ball.x = gx + nx * (MATCH.ballRadius + PITCH.postRadius + 0.5);
          ball.y = py + ny * (MATCH.ballRadius + PITCH.postRadius + 0.5);
        }
      }
    }
  }
}

function awardGoal(state, team) {
  state.score[team]++;
  state.stats.goals[team]++;
  const scorer = TEAMS[team].short;
  const text = `GOAL! ${scorer} ${state.score[0]} – ${state.score[1]}`;
  state.goalFlash = { team, text };
  setMessage(state, text, 2.6);
  logEvent(state, 'goal', text);
  state.phase = 'goal';
  state.phaseT = 0;
  state.ball.vx = 0;
  state.ball.vy = 0;
}

function startRestart(state, kind, team, x, y) {
  state.restart = { kind, team, x, y };
  state.phase = 'restart';
  state.phaseT = 0;
  const label =
    kind === 'corner'
      ? 'Corner'
      : kind === 'goalkick'
        ? 'Goal kick'
        : kind === 'throwin'
          ? 'Throw-in'
          : 'Kick-off';
  setMessage(state, `${label} — ${TEAMS[team].short}`, 1.4);
  logEvent(state, 'restart', `${label} (${TEAMS[team].short})`);
}

function resolveRestart(state) {
  const r = state.restart;
  state.ball.x = r.x;
  state.ball.y = r.y;
  state.ball.vx = 0;
  state.ball.vy = 0;
  // Nearest outfield player of the restart team takes the ball.
  let best = null;
  let bd = Infinity;
  for (const p of state.players) {
    if (p.team !== r.team || p.role === 'GK') continue;
    const d = dist(p.x, p.y, r.x, r.y);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  if (best) {
    best.x = clamp(r.x - TEAMS[r.team].attackDir * 20, 20, PITCH.w - 20);
    best.y = clamp(r.y, 20, PITCH.h - 20);
    state.ball.owner = best.id;
    state.ball.lastTouch = r.team;
  }
  if (r.team === 0) autoSwitch(state);
  state.restart = null;
  state.phase = 'play';
  state.phaseT = 0;
}

function checkOutOfBounds(state) {
  const b = state.ball;
  const inMouth = b.y > mouthTop && b.y < mouthBot;
  // Goals first: crossing the line inside the mouth.
  if (b.x < -MATCH.ballRadius && inMouth) return awardGoal(state, 1); // Azure attacks left
  if (b.x > PITCH.w + MATCH.ballRadius && inMouth) return awardGoal(state, 0);
  // Goal line, outside the mouth: corner or goal kick.
  if (b.x < -MATCH.ballRadius || b.x > PITCH.w + MATCH.ballRadius) {
    const attackingLeft = b.x < 0;
    const lastTouch = b.lastTouch;
    // The team attacking the line it crossed gets a corner if a defender
    // touched it last, otherwise the defending team gets a goal kick.
    const attackingTeam = attackingLeft ? 1 : 0;
    const defendingTeam = 1 - attackingTeam;
    if (lastTouch === defendingTeam) {
      const cx = attackingLeft ? 14 : PITCH.w - 14;
      const cy = b.y < midY ? 14 : PITCH.h - 14;
      startRestart(state, 'corner', attackingTeam, cx, cy);
    } else {
      const gx = attackingLeft ? 60 : PITCH.w - 60;
      startRestart(state, 'goalkick', defendingTeam, gx, midY + (b.y < midY ? -90 : 90));
    }
    return;
  }
  // Touchline: throw-in to the team that did not touch it last.
  if (b.y < -MATCH.ballRadius || b.y > PITCH.h + MATCH.ballRadius) {
    const throwTeam = 1 - b.lastTouch;
    startRestart(state, 'throwin', throwTeam, clamp(b.x, 30, PITCH.w - 30), b.y < 0 ? 14 : PITCH.h - 14);
  }
}

// Keeper save: a ball heading into the goal is stopped if the keeper is
// close to its crossing point and the save roll succeeds.
function keeperSaveCheck(state) {
  const b = state.ball;
  if (b.owner !== -1) return;
  for (const team of [0, 1]) {
    const gx = goalX(team);
    const headingToGoal = (gx === 0 && b.vx < -260) || (gx === PITCH.w && b.vx > 260);
    if (!headingToGoal) continue;
    const keeper = state.players.find((p) => p.team !== team && p.role === 'GK');
    const t = (gx - b.x) / (b.vx || 1);
    if (t < 0 || t > 0.9) continue;
    const crossY = b.y + b.vy * t;
    if (crossY < mouthTop - 10 || crossY > mouthBot + 10) continue;
    const reach = dist(keeper.x, keeper.y, gx, crossY);
    const saveChance = clamp(0.92 - reach / 210, 0.3, 0.85);
    if (state.rng() < saveChance) {
      // Parry: ball bounces back out, loose.
      b.vx = -b.vx * 0.45 + (state.rng() - 0.5) * 160;
      b.vy = (state.rng() - 0.5) * 320;
      b.x = gx + (gx === 0 ? 26 : -26);
      b.lastTouch = keeper.team;
      setMessage(state, `Saved by the keeper!`, 1.4);
      logEvent(state, 'save', `Keeper save (${TEAMS[keeper.team].short})`);
      return;
    }
  }
}

// --- Main step ---------------------------------------------------------------

export function stepMatch(state, input, dt) {
  if (state.phase === 'title' || state.phase === 'fulltime') return;
  state.phaseT += dt;
  if (state.messageT > 0) state.messageT -= dt;

  if (state.phase === 'halftime') {
    if (state.phaseT >= 2.5) {
      state.half = 2;
      state.clock = 0;
      resetKickoff(state, 1); // Azure kick off the second half
      state.phase = 'play';
      state.phaseT = 0;
      setMessage(state, 'Second half — Azure kick off', 2);
      logEvent(state, 'half', 'Second half begins');
    }
    return;
  }

  if (state.phase === 'goal') {
    if (state.phaseT >= 2.6) {
      const conceded = 1 - state.goalFlash.team;
      state.goalFlash = null;
      resetKickoff(state, conceded);
      state.phase = 'play';
      state.phaseT = 0;
    }
    return;
  }

  if (state.phase === 'restart') {
    if (state.phaseT >= 1.2) resolveRestart(state);
    return;
  }

  // phase === 'play'
  state.clock += dt;
  for (const p of state.players) {
    p.kickCooldown = Math.max(0, p.kickCooldown - dt);
    p.tackleCd = Math.max(0, p.tackleCd - dt);
  }

  // Possession stat.
  if (state.ball.owner !== -1) {
    const owner = playerById(state, state.ball.owner);
    if (owner) state.stats.possession[owner.team] += dt;
  }

  // Controlled player (team 0) follows the human / autopilot input.
  const ctrl = controlledPlayer(state);
  if (ctrl && state.ball.owner === ctrl.id) {
    const sprint = input.sprint ? MATCH.sprintSpeed : MATCH.outfieldSpeed;
    const len = Math.hypot(input.mx, input.my);
    if (len > 0.01) {
      ctrl.vx = (input.mx / Math.max(1, len)) * sprint * Math.min(1, len);
      ctrl.vy = (input.my / Math.max(1, len)) * sprint * Math.min(1, len);
      ctrl.face = ctrl.vx !== 0 ? Math.sign(ctrl.vx) : ctrl.face;
    } else {
      ctrl.vx = 0;
      ctrl.vy = 0;
    }
    ctrl.x = clamp(ctrl.x + ctrl.vx * dt, 12, PITCH.w - 12);
    ctrl.y = clamp(ctrl.y + ctrl.vy * dt, 12, PITCH.h - 12);
    if (input.pass && ctrl.kickCooldown <= 0) tryPass(state, ctrl);
    else if (input.shoot && ctrl.kickCooldown <= 0) tryShoot(state, ctrl, 1);
  } else if (ctrl) {
    // Controlled player without the ball: the human (or autopilot) steers
    // them; with no input they close down the ball on their own.
    const len = Math.hypot(input.mx, input.my);
    if (len > 0.01) {
      const speed = input.sprint ? MATCH.sprintSpeed : MATCH.outfieldSpeed;
      ctrl.vx = (input.mx / Math.max(1, len)) * speed * Math.min(1, len);
      ctrl.vy = (input.my / Math.max(1, len)) * speed * Math.min(1, len);
      ctrl.face = ctrl.vx !== 0 ? Math.sign(ctrl.vx) : ctrl.face;
      ctrl.x = clamp(ctrl.x + ctrl.vx * dt, 12, PITCH.w - 12);
      ctrl.y = clamp(ctrl.y + ctrl.vy * dt, 12, PITCH.h - 12);
    } else {
      const target =
        state.ball.owner !== -1 ? playerById(state, state.ball.owner) : state.ball;
      moveToward(ctrl, target.x, target.y, MATCH.outfieldSpeed, dt);
    }
  }

  // Everyone else runs their AI (including the whole Azure team).
  for (const p of state.players) {
    if (p.id === state.controlledId) continue;
    aiMove(state, p, dt);
    p.x = clamp(p.x, 10, PITCH.w - 10);
    p.y = clamp(p.y, 10, PITCH.h - 10);
  }

  // Tackles: an opponent close to the carrier can win the ball. Each
  // player has their own cooldown, so one eager tackler cannot block the
  // other team's challenges.
  const carrier = state.ball.owner !== -1 ? playerById(state, state.ball.owner) : null;
  if (carrier) {
    for (const opp of state.players) {
      if (opp.team === carrier.team || opp.tackleCd > 0) continue;
      if (dist(opp.x, opp.y, carrier.x, carrier.y) < MATCH.tackleRadius + MATCH.playerRadius - 6) {
        if (state.rng() < 0.55) {
          state.ball.owner = opp.id;
          state.ball.lastTouch = opp.team;
          state.stats.tackles[opp.team]++;
          opp.tackleCd = 0.6;
          if (opp.team === 0) autoSwitch(state);
          logEvent(state, 'tackle', `${TEAMS[opp.team].short} win it back`);
        } else {
          opp.tackleCd = 0.4;
        }
        break;
      }
    }
  }

  // Ball: glued to its owner, or free with friction.
  const ball = state.ball;
  if (ball.owner !== -1) {
    const owner = playerById(state, ball.owner);
    if (owner) {
      ball.x = owner.x + owner.face * MATCH.dribbleOffset;
      ball.y = owner.y + 4;
      ball.vx = 0;
      ball.vy = 0;
    } else {
      ball.owner = -1;
    }
  } else {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const damp = Math.exp(-1.1 * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    if (Math.hypot(ball.vx, ball.vy) < 12) {
      ball.vx = 0;
      ball.vy = 0;
    }
    bounceOffPosts(state);
    keeperSaveCheck(state);
    // Loose-ball pickup by whoever gets there first.
    if (state.phase === 'play') {
      let best = null;
      let bd = Infinity;
      for (const p of state.players) {
        const d = dist(p.x, p.y, ball.x, ball.y);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      const speed = Math.hypot(ball.vx, ball.vy);
      if (best && bd < MATCH.pickupRadius + 4 && speed < 430) {
        state.passTarget = -1;
        ball.owner = best.id;
        ball.lastTouch = best.team;
        ball.vx = 0;
        ball.vy = 0;
        if (best.team === 0) autoSwitch(state);
      }
    }
  }

  // Out of bounds / goals.
  if (state.phase === 'play') checkOutOfBounds(state);

  // Clock: half-time at 90 s, full-time at 180 s.
  if (state.phase === 'play' && state.clock >= MATCH.halfSeconds) {
    if (state.half === 1) {
      state.phase = 'halftime';
      state.phaseT = 0;
      setMessage(state, `Half-time: ${TEAMS[0].short} ${state.score[0]} – ${state.score[1]} ${TEAMS[1].short}`, 2.5);
      logEvent(state, 'half', `Half-time ${state.score[0]}–${state.score[1]}`);
    } else {
      state.phase = 'fulltime';
      state.phaseT = 0;
      state.finished = true;
      state.winner =
        state.score[0] > state.score[1] ? 0 : state.score[1] > state.score[0] ? 1 : -1;
      const result =
        state.winner === 0
          ? 'Crimson Strikers win the Cup!'
          : state.winner === 1
            ? 'Azure Rovers win the Cup.'
            : 'It ends all square.';
      logEvent(state, 'fulltime', `Full-time ${state.score[0]}–${state.score[1]} — ${result}`);
    }
  }
}

export function startMatch(state) {
  state.phase = 'play';
  state.phaseT = 0;
  state.clock = 0;
  state.half = 1;
  state.score = [0, 0];
  state.stats = { shots: [0, 0], goals: [0, 0], possession: [0, 0], passes: [0, 0], tackles: [0, 0] };
  state.events = [];
  state.finished = false;
  state.winner = -1;
  resetKickoff(state, 0);
  logEvent(state, 'kickoff', 'Crimson Strikers kick off');
}
