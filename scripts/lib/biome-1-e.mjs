import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';
import { shoot } from './movement.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const load = async (path) => (await runnerImport(`${ROOT}${path}`, { root: ROOT, logLevel: 'error' })).module;

const REPLAYS = new URL('../replays/', import.meta.url);
const replayText = (name) => readFileSync(new URL(`${name}.json`, REPLAYS), 'utf8');

/** Feet heights in the clear replay, the top of a ledge, where the next obstacle is in view: the lanterns and each new room. */
const MOMENTS = [
  { y: 562, name: 'base-lantern' },
  { y: 574, name: 'thorn-pit' },
  { y: 577, name: 'chimney' },
  { y: 603, name: 'dash-over-thorns' },
  { y: 618, name: 'lumen-lantern' },
  { y: 625, name: 'lumen-ladder' },
  { y: 640, name: 'lit-lid' },
  { y: 643, name: 'lumen-run' },
  { y: 660, name: 'lit-bridge' },
  { y: 669, name: 'crumbler-steps' },
  { y: 681, name: 'wisp-lantern' },
  { y: 687, name: 'first-bar' },
  { y: 693, name: 'ember-on-the-way' },
  { y: 702, name: 'second-bar' },
  { y: 708, name: 'thorn-strip' },
  { y: 717, name: 'third-bar' },
  { y: 722, name: 'feather-lantern' },
  { y: 728, name: 'feather-float' },
  { y: 733, name: 'feather-second-rise' },
  { y: 741, name: 'ember-nook' },
  { y: 764, name: 'crumbler-bridge' },
  { y: 767, name: 'thorn-ceiling' },
  { y: 775, name: 'last-lantern' },
  { y: 787, name: 'last-ladder' },
  { y: 796, name: 'nub-under-the-lid' },
  { y: 799, name: 'last-bar' },
  { y: 809, name: 'crown-lantern' },
  { y: 812, name: 'finale-decoy' },
  { y: 820, name: 'finale-nub' },
  { y: 822, name: 'finale-over-the-lid' },
  { y: 828, name: 'finale-bar' },
  { y: 834, name: 'crown-shrine' },
];
/** Thorns this far above the feet must already be on screen. */
const LOOK_TILES = 6;

async function openSection(page, port) {
  await page.goto(`http://localhost:${port}/?world=biome-1&start=e-crown:0&play`);
  await page.waitForFunction(() => window.__climb !== undefined);
}

function floatBits(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

/**
 * Plays a replay and samples every frame until it ends: the events, the frames where thorns within
 * `LOOK_TILES` above the feet have a part in that band outside the camera's view, and the frame the feet first reach each moment's height.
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
          for (const m of moments) {
            if (!(m.name in reached) && player.pos.y >= m.y) reached[m.name] = tick;
          }
          if (state.replay.mode === 'playing' && state.app !== 'finished') requestAnimationFrame(sample);
          else resolve({ player, events: [...events.values()], hidden, reached });
        };
        requestAnimationFrame(sample);
      }),
    { json: text, moments, look: LOOK_TILES },
  );
}

const endBits = (player) => ({ x: floatBits(player.pos.x), y: floatBits(player.pos.y), vx: floatBits(player.vel.x), vy: floatBits(player.vel.y), mode: player.mode.kind });

/** The page stops stepping on the end card, so the browser run is held to the sim's state on the step the crown is reached. */
async function finishedPlayer(text) {
  const [{ parseReplay }, { playReplay: play }, { worldNamed }] = await Promise.all([
    load('src/debug/replay-json.ts'),
    load('src/sim/replay.ts'),
    load('src/game/worlds.ts'),
  ]);
  const { replay, world } = parseReplay(text, worldNamed);
  const finished = play(replay, world).find((run) => run.finishedAt !== null);
  if (!finished) throw new Error('the replay never reaches the crown');
  return finished.player;
}

function playReplay(name, seeds, potions) {
  return async ({ page }, { outDir, device, port }) => {
    await openSection(page, port);
    const text = replayText(name);
    const expected = endBits(await finishedPlayer(text));
    const { player, events, hidden } = await playWatching(page, text, []);
    const end = endBits(player);
    const drift = Object.keys(end).filter((key) => end[key] !== expected[key]);
    const screenshot = await shoot(page, outDir, `${name}-${device}`);
    const count = (kind) => events.filter((k) => k === kind).length;
    const tally = { died: count('died'), seedTaken: count('seedTaken'), potionTaken: count('potionTaken'), biomeFinished: count('biomeFinished') };
    return { screenshot, drift, tally, hiddenThorns: hidden.length, pass: drift.length === 0 && tally.died === 0 && tally.biomeFinished === 1 && tally.seedTaken === seeds && tally.potionTaken === potions };
  };
}

/** Screenshots each moment as the clear replay's feet first reach its height. */
async function moments({ page }, { outDir, device, port }) {
  await openSection(page, port);
  const shots = [];
  const done = playWatching(page, replayText('biome-1-e-crown-clear'), MOMENTS);
  for (const m of MOMENTS) {
    await page.waitForFunction((y) => {
      return window.__climb.getState().player.pos.y >= y;
    }, m.y, { polling: 'raf', timeout: 60_000 });
    shots.push(await shoot(page, outDir, `e-crown-${m.name}-${device}`));
  }
  const { hidden, reached } = await done;
  const missed = MOMENTS.filter((m) => !(m.name in reached)).map((m) => m.name);
  return { screenshot: shots.at(-1), shots, missed, hiddenThorns: hidden.length, firstHidden: hidden[0] ?? null, pass: missed.length === 0 && hidden.length === 0 };
}

/** The pods the main route drinks: two Lumen, three Wisp, two Feather, Lumen and Wisp in the last room, and Lumen and Wisp in the finale. */
const CLEAR_POTIONS = 11;
/** The secrets replay also drinks the seed ladder's Lumen and the Ember beside the second seed. */
const SECRETS_POTIONS = CLEAR_POTIONS + 2;

export const eCrownScenarios = {
  'e-crown-clear': playReplay('biome-1-e-crown-clear', 0, CLEAR_POTIONS),
  'e-crown-secrets': playReplay('biome-1-e-crown-secrets', 2, SECRETS_POTIONS),
  'e-crown-moments': moments,
};
