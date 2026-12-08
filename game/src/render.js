// Striker's Cup — Canvas 2D rendering. Draws the pitch, goals, teams, ball,
// HUD and every screen overlay from the match state, nothing else.
import { CANVAS, MATCH, PITCH, TEAMS } from './config.js';

const { ox, oy } = CANVAS;
const midY = PITCH.h / 2;
const mouthTop = midY - PITCH.goalMouth / 2;
const mouthBot = midY + PITCH.goalMouth / 2;

function fmtClock(seconds) {
  const total = Math.floor(seconds);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPitch(ctx) {
  // Mown stripes.
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3da33f' : '#359138';
    ctx.fillRect(ox + (i * PITCH.w) / 10, oy, PITCH.w / 10, PITCH.h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = PITCH.lineWidth;
  ctx.strokeRect(ox, oy, PITCH.w, PITCH.h);
  // Halfway line + centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(ox + PITCH.w / 2, oy);
  ctx.lineTo(ox + PITCH.w / 2, oy + PITCH.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ox + PITCH.w / 2, oy + midY, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ox + PITCH.w / 2, oy + midY, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  // Penalty boxes and six-yard boxes, both ends.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? ox : ox + PITCH.w;
    const s = side === 0 ? 1 : -1;
    ctx.strokeRect(x0, oy + midY - 130, s * 150, 260);
    ctx.strokeRect(x0, oy + midY - 78, s * 62, 156);
    // Penalty spot.
    ctx.beginPath();
    ctx.arc(x0 + s * 108, oy + midY, 4, 0, Math.PI * 2);
    ctx.fill();
    // Corner arcs.
    for (const cy of [oy, oy + PITCH.h]) {
      ctx.beginPath();
      ctx.arc(x0, cy, 12, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawGoals(ctx) {
  for (const side of [0, 1]) {
    const x0 = side === 0 ? ox - PITCH.goalDepth : ox + PITCH.w;
    // Net.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x0, oy + mouthTop, PITCH.goalDepth, PITCH.goalMouth);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(x0 + (i * PITCH.goalDepth) / 6, oy + mouthTop);
      ctx.lineTo(x0 + (i * PITCH.goalDepth) / 6, oy + mouthBot);
      ctx.stroke();
    }
    for (let i = 1; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(x0, oy + mouthTop + (i * PITCH.goalMouth) / 8);
      ctx.lineTo(x0 + PITCH.goalDepth, oy + mouthTop + (i * PITCH.goalMouth) / 8);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x0 + (side === 0 ? PITCH.goalDepth : 0), oy + mouthTop);
    ctx.lineTo(x0 + (side === 0 ? PITCH.goalDepth : 0), oy + mouthBot);
    ctx.stroke();
    ctx.fillStyle = '#ffdf3d';
    for (const py of [mouthTop, mouthBot]) {
      ctx.beginPath();
      ctx.arc(ox + (side === 0 ? 0 : PITCH.w), oy + py, PITCH.postRadius + 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPlayer(ctx, p, isControlled, time) {
  const x = ox + p.x;
  const y = oy + p.y;
  const team = TEAMS[p.team];
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(x + 3, y + 5, 14, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Controlled-player ring, gently pulsing.
  if (isControlled) {
    ctx.strokeStyle = `rgba(255,223,61,${0.75 + 0.25 * Math.sin(time * 5)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, MATCH.playerRadius + 6, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Shirt.
  ctx.fillStyle = team.shirt;
  ctx.beginPath();
  ctx.arc(x, y, MATCH.playerRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Number.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), x, y + 0.5);
  // Keeper gloves: a little yellow band under the number.
  if (p.role === 'GK') {
    ctx.fillStyle = '#ffdf3d';
    ctx.fillRect(x - 8, y + 8, 16, 3);
  }
}

function drawBall(ctx, ball, time) {
  const x = ox + ball.x;
  const y = oy + ball.y;
  const bob = Math.hypot(ball.vx, ball.vy) > 200 ? Math.sin(time * 18) * 2 : 0;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(x + 3, y + 6, 9, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y + bob, MATCH.ballRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Pentagon spots, rotating with travel.
  ctx.fillStyle = '#222';
  const rot = time * 2 + ball.x * 0.01;
  for (let i = 0; i < 3; i++) {
    const a = rot + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * 4.5, y + bob + Math.sin(a) * 4.5, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHud(ctx, state) {
  // Top bar.
  ctx.fillStyle = '#10240f';
  ctx.fillRect(0, 0, CANVAS.w, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const clockText = state.phase === 'fulltime' ? 'FULL-TIME' : fmtClock(state.clock + (state.half - 1) * 90);
  ctx.fillText(
    `${TEAMS[0].short}  ${state.score[0]} – ${state.score[1]}  ${TEAMS[1].short}`,
    CANVAS.w / 2,
    20,
  );
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = '#cfe8c9';
  ctx.fillText(
    `${state.half === 1 ? '1st half' : '2nd half'}  •  ${clockText}  •  Shots ${state.stats.shots[0]}–${state.stats.shots[1]}`,
    CANVAS.w / 2,
    43,
  );
  // Possession bar, right side (50–50 until someone has held the ball).
  const totalPoss = state.stats.possession[0] + state.stats.possession[1];
  const share = totalPoss > 0 ? state.stats.possession[0] / totalPoss : 0.5;
  const bx = CANVAS.w - 260;
  ctx.fillStyle = '#2f6fe0';
  ctx.fillRect(bx, 18, 200, 12);
  ctx.fillStyle = '#e23b3b';
  ctx.fillRect(bx, 18, 200 * share, 12);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  ctx.strokeRect(bx, 18, 200, 12);
  ctx.fillStyle = '#ffffff';
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Possession ${Math.round(share * 100)}% – ${Math.round((1 - share) * 100)}%`, bx, 44);
  // Best result, left side.
  if (state.best) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffdf3d';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(`Best: ${state.best}`, 16, 22);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#cfe8c9';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('WASD move · X pass · Space shoot · Shift sprint · P pause · M mute', 16, 42);
}

function drawMessage(ctx, state) {
  if (state.messageT <= 0 || !state.message) return;
  const alpha = Math.min(1, state.messageT);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const x = CANVAS.w / 2;
  const y = 120;
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.strokeText(state.message, x, y);
  ctx.fillStyle = '#ffdf3d';
  ctx.fillText(state.message, x, y);
  ctx.restore();
}

function overlay(ctx, title, lines, accent = '#ffdf3d') {
  ctx.fillStyle = 'rgba(6,20,8,0.82)';
  ctx.fillRect(0, 0, CANVAS.w, CANVAS.h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accent;
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.fillText(title, CANVAS.w / 2, 250);
  ctx.fillStyle = '#ffffff';
  ctx.font = '22px system-ui, sans-serif';
  lines.forEach((line, i) => {
    ctx.fillText(line, CANVAS.w / 2, 330 + i * 38);
  });
}

export function render(ctx, state, time) {
  ctx.clearRect(0, 0, CANVAS.w, CANVAS.h);
  ctx.fillStyle = '#1d5c22';
  ctx.fillRect(0, 0, CANVAS.w, CANVAS.h);
  drawPitch(ctx);
  drawGoals(ctx);
  // Ball under players when loose, over them when carried? Keep it simple:
  // players first, then the ball on top so it is always visible.
  for (const p of state.players) {
    drawPlayer(ctx, p, p.id === state.controlledId && state.phase === 'play', time);
  }
  drawBall(ctx, state.ball, time);
  drawHud(ctx, state);
  // The goal flash already shouts GOAL! in the middle of the pitch; the
  // banner would print the same line twice.
  if (state.phase !== 'goal') drawMessage(ctx, state);

  if (state.phase === 'title') {
    overlay(ctx, "STRIKER'S CUP", [
      'Crimson Strikers vs Azure Rovers  •  5-a-side  •  2 × 90 seconds',
      'You control the ringed Crimson player — the game auto-switches to the',
      'teammate nearest the ball. Pass with X, shoot with Space, sprint with Shift.',
      'Click a teammate to pass to them, or click near the goal to shoot.',
      '',
      'Press Enter or click to kick off',
    ]);
  } else if (state.phase === 'goal' && state.goalFlash) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.phaseT * 2);
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeText(state.goalFlash.text, CANVAS.w / 2, CANVAS.h / 2 - 40);
    ctx.fillStyle = '#ffdf3d';
    ctx.fillText(state.goalFlash.text, CANVAS.w / 2, CANVAS.h / 2 - 40);
    ctx.restore();
  } else if (state.phase === 'halftime') {
    overlay(ctx, 'HALF-TIME', [
      `${TEAMS[0].name} ${state.score[0]} – ${state.score[1]} ${TEAMS[1].name}`,
      `Shots ${state.stats.shots[0]}–${state.stats.shots[1]}  •  Passes ${state.stats.passes[0]}–${state.stats.passes[1]}`,
      'Second half starts shortly…',
    ]);
  } else if (state.phase === 'fulltime') {
    const result =
      state.winner === 0
        ? '🏆 Crimson Strikers win the Cup!'
        : state.winner === 1
          ? 'Azure Rovers take the Cup.'
          : 'It ends all square — a draw.';
    overlay(ctx, 'FULL-TIME', [
      `${TEAMS[0].name} ${state.score[0]} – ${state.score[1]} ${TEAMS[1].name}`,
      result,
      `Shots ${state.stats.shots[0]}–${state.stats.shots[1]}  •  Passes ${state.stats.passes[0]}–${state.stats.passes[1]}  •  Tackles ${state.stats.tackles[0]}–${state.stats.tackles[1]}`,
      '',
      'Press R to play again',
    ]);
  } else if (state.paused) {
    overlay(ctx, 'PAUSED', ['Press P to resume', 'M to mute the sound']);
  }
}
