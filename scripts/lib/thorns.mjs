import { getState, scriptInput, shoot, waitFor } from './movement.mjs';
import { bodyScreenRectPx } from './umbo.mjs';
import { stopWatching, watchRun } from './run.mjs';
import { SHADER_PROBE } from './shaders.mjs';

const WORLD = 'proving-thorns';
/** The floor bed of the proving chunk, in tiles, x 7 to 10 and y 1 to 2. */
const BED = { left: 7, right: 10, bottom: 1, top: 2 };
/** How far a thorn pixel must sit from the same pixel without thorns in some channel, out of 255. */
const RIM_CONTRAST = 40;
/** The least share of the bed's pixels the thorns must change by that much. */
const THORN_SHARE = 0.03;

async function openWorld(page, port, query = '') {
  await page.goto(`http://localhost:${port}/?world=${WORLD}&play${query}`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForFunction(() => window.__climb.getState().run.phase.kind === 'playing');
}

const hold = (page, button, down, step = 0) => scriptInput(page, [{ step, button, down }]);

/** Resolves with the first `died` event the page logs, or null after `timeoutMs`. */
async function firstDeath(page, timeoutMs = 8000) {
  try {
    await page.waitForFunction(() => window.__climb.getState().events.some(({ event }) => event.kind === 'died'), undefined, {
      polling: 'raf',
      timeout: timeoutMs,
    });
  } catch {
    return null;
  }
  return (await getState(page)).events.find(({ event }) => event.kind === 'died').event;
}

async function thornsWalk({ page }, { outDir, device, port }) {
  await openWorld(page, port);
  await watchRun(page);
  await hold(page, 'right', true);
  const died = await firstDeath(page);
  const shot = await shoot(page, outDir, `thorns-walk-${device}`);
  await waitFor(page, () => window.__climb.getState().run.phase.kind === 'playing' && window.__climb.getState().events.some(({ event }) => event.kind === 'respawned'));
  const { events } = await stopWatching(page);
  const after = await getState(page);
  return {
    died,
    deaths: events.filter((e) => e.kind === 'died').map((e) => e.cause),
    respawnedAt: after.player.pos,
    screenshot: shot,
    pass: died?.cause === 'thorns' && events.some((e) => e.kind === 'respawned'),
  };
}

async function thornsJump({ page }, { outDir, device, port }) {
  await openWorld(page, port);
  await watchRun(page);
  await hold(page, 'right', true);
  await waitFor(page, ([left]) => window.__climb.getState().player.pos.x > left - 2.2, [BED.left]);
  await hold(page, 'jump', true);
  await hold(page, 'jump', false, 70);
  await waitFor(page, ([right]) => window.__climb.getState().player.pos.x > right + 0.8, [BED.right]);
  await hold(page, 'right', false);
  await waitFor(page, () => window.__climb.getState().player.mode.kind === 'grounded');
  const { events } = await stopWatching(page);
  const { player } = await getState(page);
  const screenshot = await shoot(page, outDir, `thorns-jump-${device}`);
  return { landedAt: player.pos, deaths: events.filter((e) => e.kind === 'died').length, screenshot, pass: events.every((e) => e.kind !== 'died') && player.pos.x > BED.right };
}

/** How many pixels of the bed's screen rectangle differ by at least `RIM_CONTRAST` in some channel between two screenshots. */
function changedPixels(page, withThorns, without, rect) {
  return page.evaluate(
    async ({ images, rect, contrast }) => {
      const read = async (b64) => {
        const image = new Image();
        image.src = `data:image/png;base64,${b64}`;
        await image.decode();
        const canvas = new OffscreenCanvas(image.width, image.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        const x = Math.max(0, Math.floor(rect.left));
        const y = Math.max(0, Math.floor(rect.top));
        return ctx.getImageData(x, y, Math.ceil(rect.right) - x, Math.ceil(rect.bottom) - y);
      };
      const [a, b] = await Promise.all(images.map(read));
      let changed = 0;
      for (let i = 0; i < a.data.length; i += 4) {
        if ([0, 1, 2].some((c) => Math.abs(a.data[i + c] - b.data[i + c]) >= contrast)) changed++;
      }
      return { changed, pixels: a.width * a.height };
    },
    { images: [withThorns.toString('base64'), without.toString('base64')], rect, contrast: RIM_CONTRAST },
  );
}

async function thornsLook({ page }, { outDir, device, port }) {
  await openWorld(page, port, '&quality=low');
  await page.waitForTimeout(1200);
  const { viewport, camera } = await getState(page);
  const screen = page.viewportSize();
  const tile = { x: (BED.left + BED.right) / 2, y: BED.bottom };
  const box = { halfWidth: (BED.right - BED.left) / 2, height: BED.top - BED.bottom };
  const css = bodyScreenRectPx(tile, box, viewport, screen).at(camera.y);
  const scale = await page.evaluate(() => window.devicePixelRatio);
  const bed = Object.fromEntries(Object.entries(css).map(([side, px]) => [side, px * scale]));
  const path = `${outDir}/thorns-low-${device}.png`;
  const withThorns = await page.screenshot({ path });
  await page.evaluate(() => {
    for (const { object } of window.__shaderProbe.renderables()) if (object.name === 'thorns') object.visible = false;
  });
  await page.waitForTimeout(150);
  const without = await page.screenshot();
  const { changed, pixels } = await changedPixels(page, withThorns, without, bed);
  return { quality: 'low', thornPixels: changed, bedPixels: pixels, share: changed / pixels, screenshot: path, pass: pixels > 0 && changed / pixels >= THORN_SHARE };
}

thornsLook.initScript = SHADER_PROBE;

export const thornScenarios = { 'thorns-walk': thornsWalk, 'thorns-jump': thornsJump, 'thorns-look': thornsLook };
