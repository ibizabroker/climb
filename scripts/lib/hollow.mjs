import { readFileSync } from 'node:fs';
import { getState, isInsideSolid, scriptInput, shoot, startTracking, stopTracking } from './movement.mjs';
import { fuzzScript } from './tower.mjs';

const REPLAYS = new URL('../replays/', import.meta.url);
const replayText = (name) => readFileSync(new URL(`${name}.json`, REPLAYS), 'utf8');
const STEP_HZ = 120;
const FUZZ_STEPS = 60 * STEP_HZ;
const ENTRY_FLOOR = 133;

/**
 * The hollow's moments in the clear replay, by step: each lantern and each first sight of a crumbler or thorn
 * lesson. `y` is the height of the thing the player must see before reacting to it.
 */
const MOMENTS = [
  { name: 'entry-lantern', step: 1, y: 133 },
  { name: 'bridge', step: 130, y: 139 },
  { name: 'pocket-lid', step: 460, y: 151 },
  { name: 'planks', step: 600, y: 157 },
  { name: 'second-lantern', step: 1600, y: 196 },
  { name: 'thorn-crumblers', step: 1630, y: 199 },
  { name: 'thorn-trench', step: 2000, y: 219 },
  { name: 'lid-low', step: 2666, y: 240 },
  { name: 'lid-wall', step: 3076, y: 248 },
  { name: 'lid-top', step: 3548, y: 262 },
  { name: 'lid-top-open', step: 3620, y: 262 },
  { name: 'seam', step: 'end', y: 268 },
];

async function open(page, port) {
  await page.goto(`http://localhost:${port}/?world=biome-1&start=b-hollow:0&play`);
  await page.waitForFunction(() => window.__climb !== undefined);
}

const FLOAT = new DataView(new ArrayBuffer(8));
const bits = (value) => {
  FLOAT.setFloat64(0, value);
  return FLOAT.getBigUint64(0).toString(16).padStart(16, '0');
};

/** Plays a replay and resolves on the first frame after it ends, so no round trip sits between the end and the read. */
const playToEnd = (page, json) =>
  page.evaluate(
    (text) =>
      new Promise((resolve) => {
        window.__climb.loadReplay(text);
        const seen = new Set();
        const sample = () => {
          const state = window.__climb.getState();
          for (const { tick, event } of state.events) if (['died', 'seedTaken', 'potionTaken', 'lanternLit'].includes(event.kind)) seen.add(JSON.stringify({ tick, event }));
          if (state.replay.mode === 'playing') requestAnimationFrame(sample);
          else resolve({ player: state.player, run: state.run, events: [...seen].map((e) => JSON.parse(e).event) });
        };
        requestAnimationFrame(sample);
      }),
    json,
  );

function golden(name) {
  return (async ({ page, consoleErrors }, { port, outDir, device }) => {
    const want = JSON.parse(replayText('goldens'))[name];
    await open(page, port);
    const { player, run, events } = await playToEnd(page, replayText(name));
    const end = { x: bits(player.pos.x), y: bits(player.pos.y), vx: bits(player.vel.x), vy: bits(player.vel.y), mode: player.mode.kind };
    const drift = Object.keys(end).filter((key) => end[key] !== want[key]);
    const count = (kind) => events.filter((e) => e.kind === kind).length;
    const checks = { noDrift: drift.length === 0, ranAllSteps: run.step >= want.steps, noDeaths: count('died') === 0, noConsoleErrors: consoleErrors.length === 0 };
    const screenshot = await shoot(page, outDir, `${name}-${device}`);
    return { screenshot, end: player.pos, seeds: count('seedTaken'), potions: count('potionTaken'), lanterns: count('lanternLit'), drift, checks, pass: Object.values(checks).every(Boolean) };
  });
}

/** Plays the clear replay and photographs each moment, checking the thing to react to is on screen. */
async function moments({ page, consoleErrors }, { port, outDir, device }) {
  await open(page, port);
  const json = replayText('biome-1-b-hollow-clear');
  const shots = [];
  await page.evaluate((text) => window.__climb.loadReplay(text), json);
  for (const moment of MOMENTS) {
    const state = await page.evaluate(
      (step) =>
        new Promise((resolve) => {
          const sample = () => {
            const s = window.__climb.getState();
            if ((step === 'end' ? s.replay.mode === 'playing' : s.run.step < step) && s.replay.mode === 'playing') requestAnimationFrame(sample);
            else resolve({ camera: s.camera, viewport: s.viewport, player: s.player.pos, step: s.run.step });
          };
          requestAnimationFrame(sample);
        }),
      moment.step,
    );
    const half = state.viewport.visibleHeight / 2;
    const onScreen = moment.y > state.camera.y - half && moment.y < state.camera.y + half - 1;
    const path = await shoot(page, outDir, `hollow-${moment.name}-${device}`);
    shots.push({ name: moment.name, step: state.step, player: state.player, cameraY: state.camera.y, onScreen, path });
  }
  const checks = { everyMomentOnScreen: shots.every((s) => s.onScreen), noConsoleErrors: consoleErrors.length === 0 };
  return { screenshot: shots.at(-1).path, shots, checks, pass: Object.values(checks).every(Boolean) };
}

/** 60 seconds of seeded random input from the entry lantern: no console error and never inside a solid. */
async function fuzz({ page, consoleErrors }, { port, outDir }) {
  await open(page, port);
  const { body, world } = await getState(page);
  const events = fuzzScript(42, FUZZ_STEPS);
  await startTracking(page);
  const base = await scriptInput(page, events);
  await page.waitForFunction((end) => window.__climb.getState().tick > end, base + FUZZ_STEPS, { polling: 'raf', timeout: 4 * FUZZ_STEPS * (1000 / STEP_HZ) });
  const samples = await stopTracking(page);
  const inside = samples.filter((s) => isInsideSolid(s.pos, body, world.solids));
  const highest = Math.max(...samples.map((s) => s.pos.y));
  const screenshot = await shoot(page, outDir, 'hollow-fuzz');
  const checks = { sampled: samples.length > 0, leftTheEntryFloor: highest > ENTRY_FLOOR + 1, neverInsideSolid: inside.length === 0, noConsoleErrors: consoleErrors.length === 0 };
  return { screenshot, frames: samples.length, highest, firstInside: inside[0] ?? null, consoleErrors, checks, pass: Object.values(checks).every(Boolean) };
}

export const hollowScenarios = {
  'hollow-clear': golden('biome-1-b-hollow-clear'),
  'hollow-secrets': golden('biome-1-b-hollow-secrets'),
  'hollow-moments': moments,
  'hollow-fuzz': fuzz,
};
