import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';
import { getState, isInsideSolid, mulberry32, shoot, startTracking, stopTracking } from '../movement.mjs';

const ROOT = new URL('../../../', import.meta.url).pathname;
const load = async (path) => (await runnerImport(`${ROOT}${path}`, { root: ROOT, logLevel: 'error' })).module;

const replayText = (name) => readFileSync(new URL(`../../replays/${name}.json`, import.meta.url), 'utf8');

/** Feet heights in the clear replay, the top of a ledge, where the next obstacle is in view: the lanterns, the sockets and each new room. */
const MOMENTS = [
  { y: 2, name: 'entry-lantern' },
  { y: 17, name: 'tailwind-gap' },
  { y: 19, name: 'wisp-rise' },
  { y: 26, name: 'first-spark' },
  { y: 33, name: 'socket-and-headwind' },
  { y: 37, name: 'lumen-two-winds' },
  { y: 52, name: 'crumblers-in-wind' },
  { y: 68, name: 'feather-lantern' },
  { y: 73, name: 'feather-back' },
  { y: 82, name: 'second-spark' },
  { y: 86, name: 'socket-and-wisp-tunnel' },
  { y: 93, name: 'wisp-stair' },
  { y: 114, name: 'last-wisp-rise' },
  { y: 121, name: 'exam-headwind' },
  { y: 127, name: 'exam-thorn-bed' },
  { y: 131, name: 'exam-wall' },
  { y: 139, name: 'exam-ride-out' },
  { y: 149, name: 'top' },
];
/** Thorns this far above the feet must already be on screen. */
const LOOK_TILES = 6;

async function openSection(page, port) {
  await page.goto(`http://localhost:${port}/?world=biome-2&play`);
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

/** Where the sim stands on the replay's last step. */
async function lastPlayer(text) {
  const [{ parseReplay }, { playReplay: play }, { worldNamed }] = await Promise.all([load('src/debug/replay-json.ts'), load('src/sim/replay.ts'), load('src/game/worlds.ts')]);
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
  const done = playWatching(page, replayText('biome-2-a-shore-clear'), MOMENTS);
  for (const m of MOMENTS) {
    await page.waitForFunction((y) => window.__climb.getState().player.pos.y >= y, m.y, { polling: 'raf', timeout: 60_000 });
    shots.push(await shoot(page, outDir, `a-shore-${m.name}-${device}`));
  }
  const { hidden, reached } = await done;
  const missed = MOMENTS.filter((m) => !(m.name in reached)).map((m) => m.name);
  return { screenshot: shots.at(-1), shots, missed, hiddenThorns: hidden.length, firstHidden: hidden[0] ?? null, pass: missed.length === 0 && hidden.length === 0 };
}

/** Random keys for 20 s each from the spawn, the lantern at 68 and the socket at 86 below the Wisp tunnel, counting frames with the body inside a solid. */
async function fuzz({ page }, { outDir, device, port }) {
  const KEYS = ['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'KeyA', 'KeyD', 'KeyX', 'ShiftLeft'];
  const random = mulberry32(6);
  const runs = [];
  for (const start of ['', '&start=2a-shore:2', '&start=2a-shore:3']) {
    await page.goto(`http://localhost:${port}/?world=biome-2${start}&play`);
    await page.waitForFunction(() => window.__climb !== undefined);
    const { body, world } = await getState(page);
    await startTracking(page);
    const held = new Set();
    const end = Date.now() + 20_000;
    while (Date.now() < end) {
      const key = KEYS[Math.floor(random() * KEYS.length)];
      if (held.delete(key)) await page.keyboard.up(key);
      else {
        held.add(key);
        await page.keyboard.down(key);
      }
      await page.waitForTimeout(10 + random() * 90);
    }
    for (const key of held) await page.keyboard.up(key);
    const samples = await stopTracking(page);
    runs.push({ start: start || 'spawn', frames: samples.length, framesInsideSolid: samples.filter((s) => isInsideSolid(s.pos, body, world.solids)).length });
  }
  const screenshot = await shoot(page, outDir, `a-shore-fuzz-${device}`);
  return { screenshot, runs, pass: runs.every((r) => r.frames > 0 && r.framesInsideSolid === 0) };
}

/** The main route's pods, each a room's key: Wisp, Lumen, Feather, Wisp. Both sparks are on it, and each lights the socket above it. */
const CLEAR = { seeds: 0, potions: 4, sparks: 2, kindled: 2 };

/** The scenarios of section 2a-shore, which scripts/lib/biome-2/index.mjs gathers. */
export const aShoreScenarios = {
  'a-shore-clear': playReplay('biome-2-a-shore-clear', CLEAR),
  'a-shore-secrets': playReplay('biome-2-a-shore-secrets', { ...CLEAR, seeds: 2 }),
  'a-shore-moments': moments,
  'a-shore-fuzz': fuzz,
};
