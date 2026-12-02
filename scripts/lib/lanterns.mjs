import { getState, scriptInput, shoot, waitFor, waitForTick } from './movement.mjs';
import { brightness } from './pixels.mjs';
import { eventsOf, loadReaches, stopOverlap, watchOverlap } from './reach.mjs';
import { stopWatching, watchRun } from './run.mjs';

const COLUMN_WIDTH = 18;
const WORLD = 'proving-lanterns';
const LOWER = `${WORLD}:0`;
const UPPER = `${WORLD}:1`;
/** The bloom's flash dies away after 1.4 s, so a screenshot a little later shows the lit lantern at rest. */
const BLOOM_SETTLE_MS = 2000;
/** The lit lantern's crop must be this much brighter than the unlit one's. */
const BRIGHTER = 1.25;
/** Runs the segments on the page's next steps and waits until they have all run. */
async function play(page, segments) {
  const { events, steps } = eventsOf(segments);
  const base = await scriptInput(page, events);
  await waitForTick(page, base + steps + 1);
}

const atRest = (page) =>
  waitFor(page, () => {
    const { player, run } = window.__climb.getState();
    return run.phase.kind === 'playing' && player.mode.kind === 'grounded' && player.vel.x === 0;
  });

async function open(page, query = '') {
  const url = new URL(page.url());
  url.search = `?world=${WORLD}${query}`;
  await page.goto(url.href);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(300);
}

/** The device pixels of the pods and their light, from just left of the stalk to 2.3 tiles right of it, clear of the player standing left of it. */
async function lanternClip(page, lantern) {
  const { viewport, camera } = await getState(page);
  const screen = page.viewportSize();
  const height = screen.height - viewport.letterbox.top - viewport.letterbox.bottom;
  const tile = height / viewport.visibleHeight;
  const left = COLUMN_WIDTH / 2 - viewport.visibleWidth / 2;
  const x = (lantern.base.x - left) * tile;
  const y = viewport.letterbox.top + (camera.y + viewport.visibleHeight / 2 - lantern.base.y) * tile;
  return { x: Math.max(0, x - 0.5 * tile), y: Math.max(0, y - 4.6 * tile), width: 2.8 * tile, height: 4.2 * tile };
}

async function crop(page, lantern) {
  const png = await page.screenshot({ clip: await lanternClip(page, lantern) });
  return brightness(page, png.toString('base64'));
}

const count = (events, kind) => events.filter((event) => event.kind === kind).length;

/** Walks into the lower lantern and checks it lit and brighter than the same view unlit. Umbo stands left of it in both. */
async function lanternLit({ page }, { outDir, device }) {
  await open(page);
  const { world } = await getState(page);
  const lantern = world.entities.lanterns[0];
  await play(page, [{ steps: 55, move: 1 }, { steps: 40 }]);
  await atRest(page);
  const before = (await getState(page)).run;
  const unlit = await shoot(page, outDir, `lantern-unlit-${device}`);
  const unlitBrightness = await crop(page, lantern);
  await play(page, [{ steps: 30, move: 1 }, { steps: 40 }, { steps: 70, move: -1 }, { steps: 60 }]);
  await atRest(page);
  const after = (await getState(page)).run;
  await page.waitForTimeout(BLOOM_SETTLE_MS);
  const litScreenshot = await shoot(page, outDir, `lantern-lit-${device}`);
  const litBrightness = await crop(page, lantern);
  return {
    screenshot: litScreenshot,
    unlit,
    lit: [before.lit, after.lit],
    checkpoint: after.checkpoint,
    brightness: { unlit: unlitBrightness, lit: litBrightness, ratio: litBrightness / unlitBrightness },
    pass: before.lit === 0 && after.lit === 1 && after.checkpoint === LOWER && litBrightness > unlitBrightness * BRIGHTER,
  };
}

/** Lights the lower lantern, walks off the ledge past the fall limit, and checks the player comes back standing on it. */
async function lanternRespawn({ page }, { outDir, device }) {
  await open(page);
  const { world } = await getState(page);
  const lantern = world.entities.lanterns[0];
  await watchRun(page);
  await play(page, [{ steps: 80, move: 1 }, { steps: 40 }, { steps: 50, move: 1 }, { steps: 420 }]);
  await atRest(page);
  const watched = await stopWatching(page);
  const { player, run } = await getState(page);
  const screenshot = await shoot(page, outDir, `lantern-respawn-${device}`);
  const deaths = count(watched.events, 'died');
  return {
    screenshot,
    at: player.pos,
    lantern: lantern.base,
    deaths,
    respawns: count(watched.events, 'respawned'),
    checkpoint: run.checkpoint,
    pass:
      deaths === 1 &&
      count(watched.events, 'respawned') === 1 &&
      player.pos.x === lantern.base.x &&
      player.pos.y === lantern.base.y &&
      run.checkpoint === LOWER &&
      run.lit === 1,
  };
}

/** Starts lit at the upper lantern, goes down and touches the lower one, then walks off the ledge: the death returns to the upper one. */
async function lanternHighest({ page }, { outDir, device }) {
  await open(page, `&start=${UPPER}`);
  const { world, run: start } = await getState(page);
  const [lower, upper] = world.entities.lanterns;
  await watchRun(page);
  await play(page, [{ steps: 70, move: 1 }, { steps: 50 }, { steps: 70, move: -1 }, { steps: 60 }]);
  await atRest(page);
  const touched = (await getState(page)).run;
  await play(page, [{ steps: 45, move: 1 }, { steps: 470 }]);
  await atRest(page);
  const watched = await stopWatching(page);
  const { player, run } = await getState(page);
  const screenshot = await shoot(page, outDir, `lantern-highest-${device}`);
  return {
    screenshot,
    started: { checkpoint: start.checkpoint, lit: start.lit },
    touched: { checkpoint: touched.checkpoint, lit: touched.lit },
    at: player.pos,
    upper: upper.base,
    lower: lower.base,
    deaths: count(watched.events, 'died'),
    pass:
      start.checkpoint === UPPER &&
      start.lit === 1 &&
      touched.lit === 2 &&
      touched.checkpoint === UPPER &&
      count(watched.events, 'died') === 1 &&
      player.pos.x === upper.base.x &&
      player.pos.y === upper.base.y &&
      run.checkpoint === UPPER,
  };
}

/**
 * A running jump from the spawn ledge arcs over the stalk and drops Umbo through the hanging pods, the drawn lantern
 * above and right of the tiles at its base, to land just right of the lantern, never touching those tiles. Screenshots the drop through the pods and the landing.
 */
async function lanternPods({ page }, { outDir, device }) {
  await open(page);
  const { world } = await getState(page);
  const lantern = world.entities.lanterns[0];
  const { lantern: reach, baseTiles } = await loadReaches();
  const pods = { left: baseTiles.right, bottom: baseTiles.top, right: reach.right, top: reach.top };
  await watchOverlap(page, lantern.base, { pods, baseTiles });
  const { events } = eventsOf([{ steps: 36, move: 1 }, { steps: 52, move: 1, jump: true }]);
  const base = await scriptInput(page, events);
  await waitFor(page, (at) => {
    const { x, y } = window.__climb.getState().player.pos;
    return x > at.x + 0.7 && y < at.y + 3.4;
  }, lantern.base);
  const through = await shoot(page, outDir, `lantern-pods-through-${device}`);
  await waitForTick(page, base + 150);
  await atRest(page);
  const touched = await stopOverlap(page);
  const { player, run } = await getState(page);
  await page.waitForTimeout(BLOOM_SETTLE_MS);
  const screenshot = await shoot(page, outDir, `lantern-pods-landed-${device}`);
  return {
    screenshot,
    through,
    touched,
    landed: { dx: player.pos.x - lantern.base.x, dy: player.pos.y - lantern.base.y },
    lit: run.lit,
    checkpoint: run.checkpoint,
    pass: touched.pods && !touched.baseTiles && player.pos.x > lantern.base.x + 1 && run.lit === 1 && run.checkpoint === LOWER,
  };
}

/**
 * Starts a gamer climb from the menu and walks into the lower lantern: the body overlaps it, nothing lights, and it
 * draws as it did unlit. Then Restart from the pause menu begins a Gamer run again, not a Normal one.
 */
async function lanternGamer({ page }, { outDir, device }) {
  await open(page);
  await page.locator('[aria-label="New climb"]').click();
  await page.locator('[aria-label="Gamer"]').click();
  await waitFor(page, () => window.__climb.getState().app === 'playing');
  const { world, run: start } = await getState(page);
  const lantern = world.entities.lanterns[0];
  await watchOverlap(page, lantern.base, { reach: (await loadReaches()).lantern });
  await play(page, [{ steps: 55, move: 1 }, { steps: 40 }]);
  await atRest(page);
  const unlit = await crop(page, lantern);
  await play(page, [{ steps: 30, move: 1 }, { steps: 40 }, { steps: 70, move: -1 }, { steps: 60 }]);
  await atRest(page);
  await page.waitForTimeout(BLOOM_SETTLE_MS);
  const overlapped = (await stopOverlap(page)).reach;
  const { run } = await getState(page);
  const screenshot = await shoot(page, outDir, `lantern-gamer-${device}`);
  const touched = await crop(page, lantern);
  await page.keyboard.press('Escape');
  await waitFor(page, () => window.__climb.getState().app === 'paused');
  await page.locator('[aria-label="Restart"]').click();
  await waitFor(page, () => window.__climb.getState().app === 'playing');
  const { run: restarted, player } = await getState(page);
  return {
    screenshot,
    overlapped,
    mode: [start.mode, run.mode, restarted.mode],
    lit: run.lit,
    checkpoint: run.checkpoint,
    restartedAt: player.pos,
    brightness: { before: unlit, after: touched },
    pass:
      overlapped &&
      start.mode === 'gamer' &&
      run.mode === 'gamer' &&
      restarted.mode === 'gamer' &&
      run.lit === 0 &&
      run.checkpoint === null &&
      touched <= unlit * 1.02,
  };
}
lanternGamer.title = true;

export const lanternScenarios = {
  'lantern-lit': lanternLit,
  'lantern-respawn': lanternRespawn,
  'lantern-highest': lanternHighest,
  'lantern-gamer': lanternGamer,
  'lantern-pods': lanternPods,
};
