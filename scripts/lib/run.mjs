import { readFileSync } from 'node:fs';
import { shoot } from './movement.mjs';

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

export const runScenarios = { 'death-replay': deathReplay };
