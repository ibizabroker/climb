import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';
import { getState, isInsideSolid, scriptInput, shoot } from '../movement.mjs';
import { fuzzScript } from '../tower.mjs';

const ROOT = new URL('../../../', import.meta.url).pathname;
const load = async (path) => (await runnerImport(`${ROOT}${path}`, { root: ROOT, logLevel: 'error' })).module;

const REPLAYS = new URL('../../replays/', import.meta.url);
const replayText = (name) => readFileSync(new URL(`${name}.json`, REPLAYS), 'utf8');

/** Feet heights in the clear replay where the next obstacle is in view: each lantern and each room. */
const MOMENTS = [
  { y: 522, name: 'entry-lantern' },
  { y: 537, name: 'below-the-far-ledge' },
  { y: 540, name: 'wisp-fetch' },
  { y: 547, name: 'first-socket' },
  { y: 553, name: 'feather-floor' },
  { y: 560, name: 'feather-second-rise' },
  { y: 567, name: 'first-lid' },
  { y: 588, name: 'lumen-lantern' },
  { y: 597, name: 'lit-rungs' },
  { y: 600, name: 'held-rung' },
  { y: 607, name: 'second-socket' },
  { y: 639, name: 'last-lantern' },
  { y: 651, name: 'feather-under-the-lid' },
  { y: 659, name: 'past-the-lid' },
  { y: 667, name: 'under-the-top-lid' },
  { y: 674, name: 'last-socket' },
  { y: 719, name: 'top-ledge' },
];
/** Thorns this far above the feet must already be on screen. */
const LOOK_TILES = 6;
/** Each fuzz starts at one of the section's three fixed lanterns and mashes input this long, 60 s in all. */
const FUZZ_STARTS = ['2d-gills:0', '2d-gills:2', '2d-gills:4'];
const FUZZ_STEPS = 20 * 120;

async function openSection(page, port) {
  await page.goto(`http://localhost:${port}/?world=biome-2&start=2d-gills:0&play`);
  await page.waitForFunction(() => window.__climb !== undefined);
}

function floatBits(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

/**
 * Plays a replay and samples every frame until it ends: the events, the frames where thorns within `LOOK_TILES` above
 * the feet have a part in that band outside the camera's view, and the frame the feet first reach each moment's height.
 */
function playWatching(page, text, moments) {
  return page.evaluate(
    ({ json, moments, look }) =>
      new Promise((resolve) => {
        const events = new Map();
        const hidden = [];
        const reached = {};
        window.__climb.loadReplay(json);
        const sample = () => {
          const state = window.__climb.getState();
          const { player, camera, viewport, events: recent, tick } = state;
          for (const { tick: at, event } of recent) events.set(`${at}:${JSON.stringify(event)}`, event.kind);
          const low = camera.y - viewport.visibleHeight / 2;
          const high = camera.y + viewport.visibleHeight / 2;
          for (const { rect } of state.world.entities.hazards) {
            const from = Math.max(rect.bottom, player.pos.y);
            const to = Math.min(rect.top, player.pos.y + look);
            if (from < to && (from < low || to > high)) hidden.push({ tick, feet: player.pos.y, rect });
          }
          for (const m of moments) if (!(m.name in reached) && player.pos.y >= m.y) reached[m.name] = tick;
          if (state.replay.mode === 'playing') requestAnimationFrame(sample);
          else resolve({ player, events: [...events.values()], hidden, reached });
        };
        requestAnimationFrame(sample);
      }),
    { json: text, moments, look: LOOK_TILES },
  );
}

const endBits = (player) => ({ x: floatBits(player.pos.x), y: floatBits(player.pos.y), vx: floatBits(player.vel.x), vy: floatBits(player.vel.y), mode: player.mode.kind });

/** Where the sim leaves the replay's run on its last step, which the browser run must match to the bit. */
async function lastPlayer(text) {
  const [{ parseReplay }, { playReplay: play }, { worldNamed }] = await Promise.all([
    load('src/debug/replay-json.ts'),
    load('src/sim/replay.ts'),
    load('src/game/worlds.ts'),
  ]);
  const { replay, world } = parseReplay(text, worldNamed);
  return play(replay, world).at(-1).player;
}

function playReplay(name, { seeds, potions, sparks, kindled }) {
  return async ({ page }, { outDir, device, port }) => {
    await openSection(page, port);
    const text = replayText(name);
    const expected = endBits(await lastPlayer(text));
    const { player, events, hidden } = await playWatching(page, text, []);
    const end = endBits(player);
    const drift = Object.keys(end).filter((key) => end[key] !== expected[key]);
    const screenshot = await shoot(page, outDir, `${name}-${device}`);
    const count = (kind) => events.filter((k) => k === kind).length;
    const tally = { died: count('died'), seedTaken: count('seedTaken'), potionTaken: count('potionTaken'), sparkTaken: count('sparkTaken'), lanternKindled: count('lanternKindled') };
    const pass = drift.length === 0 && tally.died === 0 && tally.seedTaken === seeds && tally.potionTaken === potions && tally.sparkTaken === sparks && tally.lanternKindled === kindled;
    return { screenshot, drift, tally, hiddenThorns: hidden.length, pass };
  };
}

/** Screenshots each moment as the clear replay's feet first reach its height. */
async function moments({ page }, { outDir, device, port }) {
  await openSection(page, port);
  const shots = [];
  const done = playWatching(page, replayText('biome-2-d-gills-clear'), MOMENTS);
  for (const m of MOMENTS) {
    await page.waitForFunction((y) => window.__climb.getState().player.pos.y >= y, m.y, { polling: 'raf', timeout: 90_000 });
    shots.push(await shoot(page, outDir, `d-gills-${m.name}-${device}`));
  }
  const { hidden, reached } = await done;
  const missed = MOMENTS.filter((m) => !(m.name in reached)).map((m) => m.name);
  return { screenshot: shots.at(-1), shots, missed, hiddenThorns: hidden.length, firstHidden: hidden[0] ?? null, pass: missed.length === 0 && hidden.length === 0 };
}

/** Mashes seeded input from each fixed lantern and fails if a living body is ever inside a solid. */
async function fuzz({ page, consoleErrors }, { outDir, device, port }) {
  const runs = [];
  for (const [i, start] of FUZZ_STARTS.entries()) {
    await page.goto(`http://localhost:${port}/?world=biome-2&start=${start}&play`);
    await page.waitForFunction(() => window.__climb !== undefined);
    const { body, world } = await getState(page);
    await page.evaluate(() => {
      const seen = [];
      window.__climbFuzzDone = false;
      const sample = () => {
        const { player } = window.__climb.getState();
        seen.push({ pos: player.pos, mode: player.mode.kind });
        if (!window.__climbFuzzDone) requestAnimationFrame(sample);
      };
      window.__climbFuzz = seen;
      requestAnimationFrame(sample);
    });
    const base = await scriptInput(page, fuzzScript(20 + i, FUZZ_STEPS));
    await page.waitForFunction((end) => window.__climb.getState().tick > end, base + FUZZ_STEPS, { polling: 1000, timeout: 4 * FUZZ_STEPS * (1000 / 120) });
    const samples = await page.evaluate(() => {
      window.__climbFuzzDone = true;
      return window.__climbFuzz;
    });
    const inside = samples.filter((s) => s.mode !== 'dead' && isInsideSolid(s.pos, body, world.solids));
    runs.push({ start, frames: samples.length, highest: Math.max(...samples.map((s) => s.pos.y)), firstInside: inside[0] ?? null });
  }
  const screenshot = await shoot(page, outDir, `d-gills-fuzz-${device}`);
  return { screenshot, runs, pass: consoleErrors.length === 0 && runs.every((r) => r.frames > 0 && r.firstInside === null) };
}

/** The drive scenarios of section 2d-gills: the clear replay drinks six keys and carries its one spark past every socket, the secrets replay also takes the second spark and both seeds and kindles two sockets. */
export const dGillsScenarios = {
  'd-gills-clear': playReplay('biome-2-d-gills-clear', { seeds: 0, potions: 6, sparks: 1, kindled: 0 }),
  'd-gills-secrets': playReplay('biome-2-d-gills-secrets', { seeds: 2, potions: 6, sparks: 2, kindled: 2 }),
  'd-gills-moments': moments,
  'd-gills-fuzz': fuzz,
};
