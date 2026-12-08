// Striker's Cup — interactive CDP play-test. Launches headless Chromium the
// same way cdp-shot.mjs does, loads the game, and drives it with real
// dispatched keyboard events: start, move, pass, shoot-until-a-goal,
// pause/resume, and a live autopilot stretch. Exits 0 only when every check
// passes and the page raised 0 exceptions / 0 console errors /
// 0 failed requests.
//
// Usage: node tools/playtest.mjs [url]  (default: file://.../game/index.html)
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const CHROME = '/opt/meta-chromium/chrome';
const DOMAINS_FILE = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const here = dirname(fileURLToPath(import.meta.url));
const url =
  process.argv[2] ??
  `file://${join(here, '..', 'game', 'index.html')}`;
const port = '9336';
const sha256 = execFileSync('sha256sum', [DOMAINS_FILE], { encoding: 'utf8' }).split(' ')[0];

const profile = `/tmp/cdp-playtest-${process.pid}`;
mkdirSync(profile, { recursive: true });
const child = spawn(CHROME, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--no-first-run',
  '--hide-scrollbars',
  '--allow-file-access-from-files',
  `--hatch-webgl-allowed-domains-file=${DOMAINS_FILE}`,
  `--hatch-webgl-allowed-domains-sha256=${sha256}`,
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  '--window-size=1280,800',
  'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });
child.stderr.on('data', (d) => {
  const line = String(d);
  if (!line.includes('dbus') && !line.includes('DBus')) process.stderr.write('[chrome] ' + line);
});

const exceptions = [];
const consoleErrors = [];
const failedRequests = [];
let target = null;
for (let i = 0; i < 40; i++) {
  await sleep(500);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`);
    if (res.ok) break;
  } catch { /* not up yet */ }
  if (i === 39) {
    console.error('playtest: chrome did not start');
    child.kill('SIGKILL');
    process.exit(2);
  }
}
try {
  const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  if (res.ok) target = await res.json();
} catch { /* fall through */ }
if (!target) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  target = list.find((t) => t.type === 'page');
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = () => reject(new Error('websocket connect failed'));
});
let nextId = 1;
const pending = new Map();
ws.onmessage = (msg) => {
  const data = JSON.parse(msg.data);
  if (data.id && pending.has(data.id)) {
    const { resolve, reject } = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) reject(new Error(JSON.stringify(data.error)));
    else resolve(data.result);
  } else if (data.method) {
    const p = data.params || {};
    if (data.method === 'Runtime.exceptionThrown') {
      exceptions.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception');
    } else if (data.method === 'Runtime.consoleAPICalled' && p.type === 'error') {
      consoleErrors.push(p.args.map((a) => a.value ?? a.description ?? '').join(' '));
    } else if (data.method === 'Network.loadingFailed') {
      failedRequests.push(p.errorText || 'loading failed');
    } else if (data.method === 'Network.responseReceived' && p.response.status >= 400) {
      failedRequests.push(`${p.response.status} ${p.response.url}`);
    }
  }
};
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
const evalJs = async (expression) => {
  const { result, exceptionDetails } = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
};

const finish = (code, results) => {
  console.log(JSON.stringify({ pageExceptions: exceptions, consoleErrors, failedRequests, checks: results }, null, 1));
  try { ws.close(); } catch { /* ignore */ }
  child.kill('SIGKILL');
  process.exit(code);
};

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  await sleep(1500);

  const results = await evalJs(`(async () => {
    const out = {};
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const key = (code, down = true) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
    const tap = async (code, holdMs = 120) => { key(code, true); await sleep(holdMs); key(code, false); };
    const G = () => window.__game.state;
    const ctrl = () => G().players.find((p) => p.id === G().controlledId);

    out.titlePhase = G().phase; // expect 'title'
    await tap('Enter');
    await sleep(300);
    out.phaseAfterEnter = G().phase; // expect 'play'
    out.kickoffOwner = G().ball.owner; // expect 4 (Crimson forward)

    // Move: hold W for 350 ms (upfield along the wing, clear of markers);
    // the controlled player must move up. (Pass is tested first, below,
    // because dribbling straight into a marker is a fair way to lose it.)
    const x0 = ctrl().x;
    const y0 = ctrl().y;
    key('KeyW', true); await sleep(350); key('KeyW', false);
    out.movedUp = ctrl().y < y0 - 15;
    out.dy = +(ctrl().y - y0).toFixed(1);

    // Pass: give the controlled player the ball at the kick-off spot and
    // press X — the pass count must rise and the ball must leave their feet.
    {
      const s = G();
      const c = ctrl();
      c.x = 499; c.y = 340; c.vx = 0; c.vy = 0;
      s.ball.owner = c.id; s.ball.x = 516; s.ball.y = 344; s.ball.vx = 0; s.ball.vy = 0;
      s.ball.lastTouch = 0;
    }
    const passes0 = G().stats.passes[0];
    const hadBall = G().ball.owner === ctrl().id;
    const kickCdAtTap = ctrl().kickCooldown;
    const ownerAtTap = G().ball.owner;
    await tap('KeyX');
    await sleep(400);
    out.hadBallBeforePass = hadBall;
    out.passCounted = G().stats.passes[0] >= passes0 + 1;
    out.diag = {
      passes0,
      passesAfter: G().stats.passes[0],
      kickCdAtTap,
      ownerAtTap,
      ownerAfter: G().ball.owner,
      passTarget: G().passTarget,
      ctrlId: G().controlledId,
      inputPassNow: window.__game.input.pass,
    };

    // Shoot until a goal: put the controlled player on the ball just
    // outside the Azure box, keeper pulled wide, then shoot for real.
    // The goal must register through the normal goal path (score + phase).
    // Each attempt waits for open play first, so a restart or a goal
    // celebration from the previous attempt cannot swallow the setup.
    let goalScored = false;
    for (let attempt = 0; attempt < 8 && !goalScored; attempt++) {
      for (let i = 0; i < 20 && G().phase !== 'play'; i++) await sleep(300);
      if (G().phase !== 'play') break;
      const s = G();
      const c = ctrl();
      c.x = 880; c.y = 340; c.vx = 0; c.vy = 0;
      const keeper = s.players.find((p) => p.team === 1 && p.role === 'GK');
      keeper.x = 1020; keeper.y = 120;
      s.ball.owner = c.id; s.ball.x = 897; s.ball.y = 344; s.ball.vx = 0; s.ball.vy = 0;
      const score0 = s.score[0];
      await tap('Space');
      await sleep(1500);
      if (G().score[0] === score0 + 1 || G().phase === 'goal') goalScored = true;
    }
    out.goalScoredByShooting = goalScored;
    out.scoreAfterShots = G().score.slice();
    out.shotsTaken = G().stats.shots[0];

    // Pause / resume (wait until play has resumed after any goal/restarts).
    for (let i = 0; i < 20 && G().phase !== 'play'; i++) await sleep(300);
    out.phaseBeforePause = G().phase;
    await tap('KeyP'); await sleep(150);
    out.pausedAfterP = G().paused === true;
    await tap('KeyP'); await sleep(150);
    out.resumedAfterP = G().paused === false;

    // Autopilot stretch: let the AI play our team for 20 s of real time
    // and confirm the clock advances and nothing throws.
    const t0 = G().clock;
    await sleep(20000);
    out.clockAdvanced = G().clock > t0;
    out.clockDelta = +(G().clock - t0).toFixed(1);
    out.phaseAfter20s = G().phase;
    return out;
  })()`);

  const passed =
    results.titlePhase === 'title' &&
    results.phaseAfterEnter === 'play' &&
    results.kickoffOwner === 4 &&
    results.movedUp === true &&
    results.hadBallBeforePass === true &&
    results.passCounted === true &&
    results.goalScoredByShooting === true &&
    results.pausedAfterP === true &&
    results.resumedAfterP === true &&
    results.clockAdvanced === true &&
    exceptions.length === 0 &&
    consoleErrors.length === 0 &&
    failedRequests.length === 0;
  finish(passed ? 0 : 1, results);
} catch (err) {
  console.error(`playtest: ${err.message}`);
  finish(1, { error: err.message });
}
