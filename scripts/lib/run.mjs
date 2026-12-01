import { devQuery } from './browser.mjs';
import { readFileSync } from 'node:fs';
import { getState, scriptInput, shoot } from './movement.mjs';

const STEP_HZ = 120;
const DYING_STEPS = 0.4 * STEP_HZ;
const ARRIVING_STEPS = 0.2 * STEP_HZ;
/** A fade out and a fade in, back to back. A run that stays out of `playing` longer is stuck. */
export const LONGEST_FADE_STEPS = DYING_STEPS + ARRIVING_STEPS;

const REPLAYS = new URL('../replays/', import.meta.url);
const replayText = (name) => readFileSync(new URL(`${name}.json`, REPLAYS), 'utf8');
const goldens = JSON.parse(replayText('goldens'));

function floatBits(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

/**
 * Samples the run every frame until `stopWatching`. It keeps each death and respawn from `getState().events`, which
 * holds 120 steps, and the longest stretch of ticks outside the `playing` phase.
 */
export function watchRun(page) {
  return page.evaluate(() => {
    const seen = new Map();
    let running = true;
    let fadeFrom = null;
    let longestFade = 0;
    const sample = () => {
      if (!running) return;
      const { tick, run, events } = window.__climb.getState();
      for (const { tick: at, event } of events) {
        if (event.kind === 'died' || event.kind === 'respawned') seen.set(`${at}:${event.kind}`, { tick: at, ...event });
      }
      if (run.phase.kind === 'playing') fadeFrom = null;
      else {
        fadeFrom ??= tick - run.phase.steps;
        longestFade = Math.max(longestFade, tick - fadeFrom);
      }
      requestAnimationFrame(sample);
    };
    window.__climbRunWatch = () => {
      running = false;
      return { events: [...seen.values()].sort((a, b) => a.tick - b.tick), longestFade };
    };
    requestAnimationFrame(sample);
  });
}

export const stopWatching = (page) => page.evaluate(() => window.__climbRunWatch());

const count = (events, kind) => events.filter((event) => event.kind === kind).length;

/** Resolves in the page on the first frame after the replay ends, so no round trip sits between the end and the read. */
function playToEnd(page, text) {
  return page.evaluate(
    (json) =>
      new Promise((resolve) => {
        window.__climb.loadReplay(json);
        const sample = () => {
          const state = window.__climb.getState();
          if (state.replay.mode === 'playing') requestAnimationFrame(sample);
          else resolve({ player: state.player, run: state.run });
        };
        requestAnimationFrame(sample);
      }),
    text,
  );
}

async function deathReplay({ page }, { outDir, device }) {
  const name = 'test-tower-death';
  const golden = goldens[name];
  await watchRun(page);
  const { player, run } = await playToEnd(page, replayText(name));
  const watched = await stopWatching(page);
  const screenshot = await shoot(page, outDir, `death-replay-${device}`);
  const end = { x: floatBits(player.pos.x), y: floatBits(player.pos.y), vx: floatBits(player.vel.x), vy: floatBits(player.vel.y), mode: player.mode.kind };
  const drift = Object.keys(end).filter((key) => end[key] !== golden[key]);
  return {
    screenshot,
    end,
    drift,
    final: player.pos,
    deaths: count(watched.events, 'died'),
    respawns: count(watched.events, 'respawned'),
    longestFade: watched.longestFade,
    stepsRun: run.step,
    pass:
      drift.length === 0 &&
      count(watched.events, 'died') === golden.deaths &&
      count(watched.events, 'respawned') === golden.deaths &&
      watched.longestFade <= LONGEST_FADE_STEPS &&
      run.phase.kind === 'playing' &&
      run.step >= golden.steps,
  };
}

/** One input event per change of a button between the frames of a version 1 replay. */
function buttonEvents(frames) {
  const events = [];
  let held = { left: false, right: false, jump: false };
  frames.forEach((frame, step) => {
    const now = { left: frame.move === -1, right: frame.move === 1, jump: frame.jumpHeld };
    if (frame.jumpPressed && held.jump) events.push({ step, button: 'jump', down: false });
    for (const button of ['left', 'right', 'jump']) {
      const rePressed = button === 'jump' && frame.jumpPressed && held.jump;
      if (now[button] !== held[button] || rePressed) events.push({ step, button, down: now[button] });
    }
    held = now;
  });
  for (const button of ['left', 'right', 'jump']) if (held[button]) events.push({ step: frames.length, button, down: false });
  return events;
}

const clickPanel = (page, label) =>
  page.evaluate((text) => [...document.querySelectorAll('.lil-gui button')].find((b) => b.textContent === text).click(), label);

/** While recording, waits for a tick past `afterTick`, the game tick that the last scripted event lands on. */
const atRest = (page, mode, afterTick, timeout) =>
  page.waitForFunction(
    ({ mode, afterTick }) => {
      const { tick, replay, player, run } = window.__climb.getState();
      const moved = replay.mode !== 'recording' || tick > afterTick;
      return replay.mode === mode && moved && run.phase.kind === 'playing' && player.mode.kind === 'grounded' && player.vel.x === 0;
    },
    { mode, afterTick },
    { polling: 'raf', timeout },
  );

const FALL_AND_RESPAWN_STEPS = 360;
const AFTER_STEPS = [
  { steps: 50, button: 'right' },
  { steps: 30, button: 'jump' },
];

/** Records the climb to the shaft top, the fall, the death, the respawn, and a hop, then replays it twice. */
async function recordDeath({ page }, { outDir, device }) {
  const climb = JSON.parse(replayText('test-tower-shaft-edge')).frames;
  const events = buttonEvents(climb);
  let step = climb.length + FALL_AND_RESPAWN_STEPS;
  for (const { steps, button } of AFTER_STEPS) {
    events.push({ step, button, down: true }, { step: step + steps, button, down: false });
    step += steps;
  }
  const timeout = 4 * (step / STEP_HZ) * 1000 + 60_000;

  await page.goto(`${new URL(page.url()).origin}/${devQuery('debug')}`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await watchRun(page);
  await clickPanel(page, 'Record');
  const base = await scriptInput(page, events);
  await atRest(page, 'recording', base + step, timeout);
  await clickPanel(page, 'Stop');
  const recorded = (await getState(page)).player;
  const watched = await stopWatching(page);
  const json = await page.evaluate(() => window.__climb.lastReplay());
  const file = JSON.parse(json);

  await clickPanel(page, 'Replay last');
  await atRest(page, 'live', 0, timeout);
  const replayed = (await getState(page)).player;
  await page.evaluate((text) => window.__climb.loadReplay(text), json);
  await atRest(page, 'live', 0, timeout);
  const loaded = (await getState(page)).player;
  const screenshot = await shoot(page, outDir, `record-death-${device}`);

  const same = (player) => JSON.stringify(player) === JSON.stringify(recorded);
  const checks = {
    diedOnce: count(watched.events, 'died') === 1,
    respawnedOnce: count(watched.events, 'respawned') === 1,
    movedAfterRespawn: recorded.pos.x !== (await getState(page)).world.spawn.x,
    version2: file.version === 2 && file.world === 'test-tower' && file.frames.every((row) => row.length === 6),
    replayButtonSameFinal: same(replayed),
    loadReplaySameFinal: same(loaded),
  };
  return {
    screenshot,
    seconds: file.frames.reduce((sum, [steps]) => sum + steps, 0) / STEP_HZ,
    rows: file.frames.length,
    bytes: json.length,
    recordedFinal: recorded.pos,
    replayedFinal: replayed.pos,
    loadedFinal: loaded.pos,
    checks,
    pass: Object.values(checks).every(Boolean),
  };
}

export const runScenarios = { 'death-replay': deathReplay, 'record-death': recordDeath };
