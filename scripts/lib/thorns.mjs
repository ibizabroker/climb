import { getState, scriptInput, shoot, waitFor } from './movement.mjs';
import { bodyScreenRectPx } from './umbo.mjs';
import { stopWatching, watchRun } from './run.mjs';
import { SHADER_PROBE } from './shaders.mjs';

const WORLD = 'proving-thorns';
/**
 * The beds of the proving chunk, in tiles. `fill` is a strip inside the solid the spines grow from, whose median
 * colour is the terrain fill. The floor bed stands over the lit backdrop, the wall bed over the rock mass in the
 * dark on desktop, where only the rim can show it.
 */
const FLOOR_BED = { name: 'floor', tiles: { left: 7, right: 10, bottom: 1, top: 2 }, fill: { left: 7, right: 10, bottom: 0.1, top: 0.9 } };
const WALL_BED = { name: 'wall', tiles: { left: 16, right: 17, bottom: 5, top: 9 }, fill: { left: 17.3, right: 17.9, bottom: 5, top: 9 } };
const BED = FLOOR_BED.tiles;
/** How far a rim pixel must sit from both the terrain fill and the same pixel without thorns, in some channel, out of 255. */
const RIM_CONTRAST = 24;
/** The least share of a bed's pixels that must be rim pixels. */
const RIM_SHARE = 0.08;
/** A bed whose backdrop median luminance is under this counts as dark. */
const DARK_BACKDROP = 70;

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

const tileRectPx = (tiles, viewport, screen, cameraY, scale) => {
  const pos = { x: (tiles.left + tiles.right) / 2, y: tiles.bottom };
  const box = { halfWidth: (tiles.right - tiles.left) / 2, height: tiles.top - tiles.bottom };
  const css = bodyScreenRectPx(pos, box, viewport, screen).at(cameraY);
  return Object.fromEntries(Object.entries(css).map(([side, px]) => [side, px * scale]));
};

/**
 * For one bed: the rim pixels (differ from the terrain fill and from the same pixel without thorns by at least
 * `RIM_CONTRAST` in some channel), and the backdrop's median luminance.
 */
function measureBed(page, withThorns, without, bed, fill) {
  return page.evaluate(
    async ({ images, bed, fill, contrast }) => {
      const read = async (b64) => {
        const image = new Image();
        image.src = `data:image/png;base64,${b64}`;
        await image.decode();
        const canvas = new OffscreenCanvas(image.width, image.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        return ctx;
      };
      const cut = (ctx, r) => {
        const x = Math.max(0, Math.floor(r.left));
        const y = Math.max(0, Math.floor(r.top));
        return ctx.getImageData(x, y, Math.max(1, Math.ceil(r.right) - x), Math.max(1, Math.ceil(r.bottom) - y));
      };
      const [withCtx, withoutCtx] = await Promise.all(images.map(read));
      const a = cut(withCtx, bed);
      const b = cut(withoutCtx, bed);
      const fillData = cut(withoutCtx, fill).data;
      const median = (channel, data, step) => {
        const values = [];
        for (let i = channel; i < data.length; i += step) values.push(data[i]);
        return values.sort((x, y) => x - y)[values.length >> 1];
      };
      const terrain = [0, 1, 2].map((c) => median(c, fillData, 4));
      const luma = (r, g, bl) => 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      const lumas = [];
      let rim = 0;
      for (let i = 0; i < a.data.length; i += 4) {
        lumas.push(luma(b.data[i], b.data[i + 1], b.data[i + 2]));
        const far = (ref) => [0, 1, 2].some((c) => Math.abs(a.data[i + c] - ref(c)) >= contrast);
        if (far((c) => terrain[c]) && far((c) => b.data[i + c])) rim++;
      }
      lumas.sort((x, y) => x - y);
      return { rim, pixels: a.width * a.height, terrain, backdropLuma: Math.round(lumas[lumas.length >> 1]) };
    },
    { images: [withThorns.toString('base64'), without.toString('base64')], bed, fill, contrast: RIM_CONTRAST },
  );
}

async function thornsLook({ page }, { outDir, device, port }) {
  await openWorld(page, port, '&quality=low');
  await page.waitForTimeout(1200);
  const { viewport, camera } = await getState(page);
  const screen = page.viewportSize();
  const scale = await page.evaluate(() => window.devicePixelRatio);
  const path = `${outDir}/thorns-low-${device}.png`;
  const withThorns = await page.screenshot({ path });
  await page.evaluate(() => {
    for (const { object } of window.__shaderProbe.renderables()) if (object.name === 'thorns') object.visible = false;
  });
  await page.waitForTimeout(150);
  const without = await page.screenshot();
  const beds = [];
  for (const bed of [FLOOR_BED, WALL_BED]) {
    const m = await measureBed(page, withThorns, without, tileRectPx(bed.tiles, viewport, screen, camera.y, scale), tileRectPx(bed.fill, viewport, screen, camera.y, scale));
    const share = m.rim / m.pixels;
    beds.push({ name: bed.name, rimPixels: m.rim, bedPixels: m.pixels, share, terrain: m.terrain, backdropLuma: m.backdropLuma, dark: m.backdropLuma < DARK_BACKDROP, pass: m.pixels > 0 && share >= RIM_SHARE });
  }
  return { quality: 'low', beds, screenshot: path, pass: beds.every((b) => b.pass) && beds.some((b) => b.dark) };
}

thornsLook.initScript = SHADER_PROBE;

export const thornScenarios = { 'thorns-walk': thornsWalk, 'thorns-jump': thornsJump, 'thorns-look': thornsLook };
