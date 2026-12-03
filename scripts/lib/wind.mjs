import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runnerImport } from 'vite';
import { getState } from './movement.mjs';
import { bodyScreenRectPx, freezeClock, until } from './umbo.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const REPLAYS = new URL('../replays/', import.meta.url);
const GOLDENS = JSON.parse(readFileSync(new URL('goldens.json', REPLAYS), 'utf8'));
const NAMES = ['proving-wind-tailwind', 'proving-wind-feather', 'proving-wind-headwind'];
/** Each room of proving-wind by where it starts, and the zone its gap sits in. */
const ROOMS = [
  { name: 'tailwind', start: null },
  { name: 'feather', start: 'proving-wind:0' },
  { name: 'headwind', start: 'proving-wind:1' },
];
const MINT = [0x52, 0xff, 0xc6];
/**
 * Pixels within reach of mint allowed per zone pixel. Biome 1's teal band puts a moth or two near mint; streaks drawn
 * too bright reached 0.3%.
 */
const MINT_SHARE = 0.0005;
const FRAME_MS = 16;
/** The harness clock runs 3 frames between the two shots, so a streak moves about 0.24 tiles. */
const SHIFT_FRAMES = 3;

function bits(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

async function open(page, port, start) {
  const query = start === null ? '' : `&start=${start}`;
  await page.goto(`http://localhost:${port}/?world=proving-wind${query}&play`);
  await page.waitForFunction(() => window.__climb !== undefined && window.__climb.getState().player.mode.kind === 'grounded');
}

/** Plays each proving-wind replay in the page and checks that it ends at its golden, to the bit. */
async function replays({ page }, { port, outDir, device }) {
  const results = {};
  for (const name of NAMES) {
    await open(page, port, null);
    const { player, run } = await page.evaluate(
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
      readFileSync(new URL(`${name}.json`, REPLAYS), 'utf8'),
    );
    const golden = GOLDENS[name];
    const end = { x: bits(player.pos.x), y: bits(player.pos.y), vx: bits(player.vel.x), vy: bits(player.vel.y), mode: player.mode.kind };
    const drift = Object.keys(end).filter((key) => end[key] !== golden[key]);
    await page.screenshot({ path: join(outDir, `${name}-${device}.png`) });
    results[name] = { drift, steps: run.step, pass: drift.length === 0 && run.step >= golden.steps };
  }
  return { results, screenshot: join(outDir, `${NAMES.at(-1)}-${device}.png`), pass: Object.values(results).every((r) => r.pass) };
}

/**
 * Reads a zone's pixels from two PNGs taken a few frames apart: how much brighter the zone is than the same rows beside
 * it, how many pixels are near mint, and which way the streaks moved in CSS pixels, as the shift that best lines up the second
 * shot's brightness with the first's.
 */
function readZone(page, a, b, zone) {
  return page.evaluate(
    async ({ a, b, zone, mint }) => {
      const load = async (b64) => {
        const image = new Image();
        image.src = `data:image/png;base64,${b64}`;
        await image.decode();
        const canvas = new OffscreenCanvas(image.width, image.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, image.width, image.height);
      };
      const [first, second] = [await load(a), await load(b)];
      const { width, height } = first;
      const scale = width / zone.cssWidth;
      const left = Math.max(0, Math.round(zone.left * scale));
      const right = Math.min(width, Math.round(zone.right * scale));
      const top = Math.max(0, Math.round(zone.top * scale));
      const bottom = Math.min(height, Math.round(zone.bottom * scale));
      const lum = (data, x, y) => {
        const i = (y * width + x) * 4;
        return data[i] + data[i + 1] + data[i + 2];
      };
      let inside = 0;
      let mintPixels = 0;
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          inside += lum(first.data, x, y);
          const i = (y * width + x) * 4;
          const d = Math.abs(first.data[i] - mint[0]) + Math.abs(first.data[i + 1] - mint[1]) + Math.abs(first.data[i + 2] - mint[2]);
          if (d < 60) mintPixels++;
        }
      }
      const span = right - left;
      const mean = inside / Math.max(1, span * (bottom - top));
      const maxShift = Math.round(span / 6);
      let best = { shift: 0, score: -Infinity };
      for (let shift = -maxShift; shift <= maxShift; shift++) {
        let score = 0;
        for (let y = top; y < bottom; y++) {
          for (let x = left + maxShift; x < right - maxShift; x++) score += (lum(first.data, x, y) - mean) * (lum(second.data, x + shift, y) - mean);
        }
        if (score > best.score) best = { shift, score };
      }
      return { pixels: span * (bottom - top), mintPixels, shift: best.shift / scale };
    },
    { a: a.toString('base64'), b: b.toString('base64'), zone, mint: MINT },
  );
}

/**
 * Opens each room at its start, with Umbo standing before the gap, and checks the wind reads before the jump: its
 * streaks show over the dark, carry no mint, and move the way the zone blows.
 */
async function read({ page }, { port, outDir, device }) {
  const { WIND_DRIFT } = (await runnerImport(`${ROOT}src/sim/wind.ts`, { root: ROOT, logLevel: 'error' })).module;
  const rooms = {};
  for (const { name, start } of ROOMS) {
    await open(page, port, start);
    await freezeClock(page);
    const state = await until(page, (p) => p.mode.kind === 'grounded', 'standing', 60);
    const screen = page.viewportSize();
    const wind = state.world.entities.winds.find((w) => w.rect.bottom <= state.player.pos.y + 0.5 && state.player.pos.y + 0.5 < w.rect.top);
    const { rect, side } = wind;
    const mapped = bodyScreenRectPx({ x: (rect.left + rect.right) / 2, y: rect.bottom }, { halfWidth: (rect.right - rect.left) / 2, height: rect.top - rect.bottom }, state.viewport, screen);
    const box = { ...mapped.at(state.camera.y), pixelsPerTile: mapped.pixelsPerTile, cssWidth: screen.width };
    const path = join(outDir, `wind-read-${name}-${device}.png`);
    const a = await page.screenshot({ path });
    for (let i = 0; i < SHIFT_FRAMES; i++) await page.clock.runFor(FRAME_MS);
    const b = await page.screenshot();
    const after = await getState(page);
    const zone = await readZone(page, a, b, box);
    const expectedShift = (WIND_DRIFT * SHIFT_FRAMES * FRAME_MS * box.pixelsPerTile) / 1000;
    const checks = {
      standing: after.player.mode.kind === 'grounded',
      noMint: zone.mintPixels <= MINT_SHARE * zone.pixels,
      movesWithTheWind: zone.shift * side >= expectedShift / 2 && zone.shift * side <= expectedShift * 1.5,
    };
    rooms[name] = { side, zone, expectedShift, checks, screenshot: path, pass: Object.values(checks).every(Boolean) };
  }
  return { rooms, screenshot: rooms.headwind.screenshot, pass: Object.values(rooms).every((r) => r.pass) };
}

export const windScenarios = {
  'wind-replays': replays,
  'wind-read': read,
};
