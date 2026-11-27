import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getState, movementScenarios, shoot } from './movement.mjs';

const waitForPlayer = (page, predicate) =>
  page.waitForFunction(
    (source) => new Function('player', `return (${source})(player)`)(window.__climb.getState().player),
    predicate.toString(),
    { polling: 'raf', timeout: 30_000 },
  );

const REPLAY_DIR = new URL('../replays/', import.meta.url).pathname;
const replayText = (name) => readFileSync(join(REPLAY_DIR, `${name}.json`), 'utf8');

async function playReplayToEnd(page, text) {
  await page.evaluate((json) => window.__climb.loadReplay(json), text);
  const samples = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const out = [];
        const sample = () => {
          const s = window.__climb.getState();
          out.push({
            tick: s.tick,
            y: s.player.pos.y,
            cameraY: s.camera.y,
            visibleHeight: s.viewport.visibleHeight,
            kind: s.player.mode.kind,
          });
          if (s.replay.mode === 'playing') requestAnimationFrame(sample);
          else resolve(out);
        };
        requestAnimationFrame(sample);
      }),
  );
  return samples;
}

function viewMargin(samples, bodyHeight) {
  return Math.min(
    ...samples.map((s) =>
      Math.min(s.y - (s.cameraY - s.visibleHeight / 2), s.cameraY + s.visibleHeight / 2 - (s.y + bodyHeight)),
    ),
  );
}

async function plotTrace(page, samples, path) {
  const view = await page.context().newPage();
  const data = samples.map((s) => [s.tick, s.y, s.cameraY, s.visibleHeight]);
  await view.setViewportSize({ width: 900, height: 600 });
  await view.setContent('<body style="margin:0;background:#0b0b0f"><canvas id="c" width="900" height="600"></canvas></body>');
  await view.evaluate((rows) => {
    const ctx = document.getElementById('c').getContext('2d');
    const t0 = rows[0][0];
    const t1 = rows[rows.length - 1][0];
    const x = (t) => 40 + ((t - t0) / (t1 - t0)) * 840;
    const y = (v) => 580 - (v / 260) * 560;
    ctx.fillStyle = 'rgba(120,160,255,0.25)';
    ctx.beginPath();
    rows.forEach(([t, , c, h], i) => (i ? ctx.lineTo(x(t), y(c + h / 2)) : ctx.moveTo(x(t), y(c + h / 2))));
    for (let i = rows.length - 1; i >= 0; i--) ctx.lineTo(x(rows[i][0]), y(rows[i][2] - rows[i][3] / 2));
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    rows.forEach(([t, py], i) => (i ? ctx.lineTo(x(t), y(py)) : ctx.moveTo(x(t), y(py))));
    ctx.stroke();
    ctx.fillStyle = '#ccc';
    ctx.font = '14px monospace';
    ctx.fillText('player height (white) inside the camera view (blue band), by tick', 40, 18);
  }, data);
  await view.screenshot({ path });
  await view.close();
}

async function towerReplay({ page }, { outDir, device }) {
  const started = Date.now();
  const samples = await playReplayToEnd(page, replayText('test-tower-clear'));
  const wallSeconds = (Date.now() - started) / 1000;
  const state = await getState(page);
  const screenshot = await shoot(page, outDir, device === 'iphone-13' ? 'tower-iphone' : 'tower-top');
  const plot = join(outDir, `camera-trace-${device}.png`);
  await plotTrace(page, samples, plot);
  const margin = viewMargin(samples, state.body.height);
  const top = state.world.height;
  return {
    screenshot,
    plot,
    wallSeconds,
    samples: samples.length,
    final: state.player.pos,
    mode: state.player.mode.kind,
    meter: state.meter,
    towerHeight: top,
    smallestViewMargin: margin,
    pass:
      state.player.mode.kind === 'grounded' &&
      state.player.pos.y === top &&
      state.meter.best === state.meter.top &&
      margin > 0,
  };
}

async function cornerBand({ page }, { outDir }) {
  const samples = await playReplayToEnd(page, replayText('test-tower-corner'));
  const state = await getState(page);
  const screenshot = await shoot(page, outDir, 'corner-band');
  return {
    screenshot,
    final: state.player.pos,
    seconds: samples.length ? (samples.at(-1).tick - samples[0].tick) / 120 : 0,
    pass: state.player.mode.kind === 'grounded' && state.player.pos.y === state.world.height,
  };
}

async function fallDeath({ page }, { outDir }) {
  await playReplayToEnd(page, replayText('test-tower-shaft-top'));
  await waitForPlayer(page, (p) => p.mode.kind === 'grounded');
  const before = await getState(page);

  await page.evaluate(() => {
    window.__peakFade = 0;
    const watch = () => {
      const opacity = Number(document.getElementById('fade').style.opacity || 0);
      window.__peakFade = Math.max(window.__peakFade, opacity);
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await page.keyboard.down('ArrowRight');
  await waitForPlayer(page, (p) => p.mode.kind === 'airborne');
  await page.keyboard.up('ArrowRight');
  await waitForPlayer(page, (p) => p.mode.kind === 'dead');
  const dead = await getState(page);
  await page.waitForFunction(
    () => window.__climb.getState().fade.phase === 'out' && window.__climb.getState().fade.steps >= 10,
    undefined,
    { polling: 'raf' },
  );
  const fading = await shoot(page, outDir, 'fall-death');
  await waitForPlayer(page, (p) => p.mode.kind === 'grounded');
  await page.waitForFunction(() => window.__climb.getState().fade.phase === 'clear', undefined, { polling: 'raf' });
  const after = await getState(page);
  await shoot(page, outDir, 'respawned');
  const peakFade = await page.evaluate(() => window.__peakFade);
  const atSpawn = after.player.pos.x === after.world.spawn.x && after.player.pos.y === after.world.spawn.y;
  return {
    screenshot: fading,
    deathHeight: dead.player.pos.y,
    startedFrom: before.player.pos,
    respawn: after.player.pos,
    bestAfter: after.meter.best,
    peakFade,
    pass: dead.player.mode.kind === 'dead' && peakFade >= 0.99 && atSpawn && after.meter.best >= 100 && after.meter.height === 0,
  };
}

async function shortDrop({ page }, { outDir }) {
  await playReplayToEnd(page, replayText('test-tower-stairs'));
  await waitForPlayer(page, (p) => p.mode.kind === 'grounded' && p.vel.x === 0);
  const before = await getState(page);
  const cameraBefore = before.camera.y;
  await page.keyboard.down('ArrowLeft');
  await waitForPlayer(page, (p) => p.mode.kind === 'airborne');
  await page.keyboard.up('ArrowLeft');
  await waitForPlayer(page, (p) => p.mode.kind === 'grounded');
  await page.waitForTimeout(1200);
  const after = await getState(page);
  const screenshot = await shoot(page, outDir, 'short-drop');
  const dropped = before.player.pos.y - after.player.pos.y;
  const margin = Math.min(
    after.player.pos.y - (after.camera.y - after.viewport.visibleHeight / 2),
    after.camera.y + after.viewport.visibleHeight / 2 - (after.player.pos.y + after.body.height),
  );
  return {
    screenshot,
    dropped,
    cameraBefore,
    cameraAfter: after.camera.y,
    mode: after.player.mode.kind,
    pass:
      after.player.mode.kind === 'grounded' &&
      dropped > 5 &&
      dropped < after.world.fallLimit &&
      after.camera.y < cameraBefore &&
      margin > 0,
  };
}

async function towerFuzz(session, options) {
  const { page } = session;
  const { outDir } = options;
  const result = await movementScenarios.fuzz(session, { ...options, fuzzMs: 60_000 });
  const state = await getState(page);
  const screenshot = await shoot(page, outDir, 'tower-fuzz');
  return { ...result, screenshot, best: state.meter.best };
}

export const towerScenarios = {
  'tower-replay': towerReplay,
  'corner-band': cornerBand,
  'fall-death': fallDeath,
  'short-drop': shortDrop,
  'tower-fuzz': towerFuzz,
};
