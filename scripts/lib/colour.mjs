import { readFileSync } from 'node:fs';
import { getState, shoot } from './movement.mjs';
import { OVERLAYS } from './umbo.mjs';

/**
 * Where the tour stops in Biome 1: the floor, one resting lantern per band, the gauntlet under the crown, and the
 * crown itself, reached by playing the crown section's clear replay to the shrine.
 */
const SPOTS = [
  { name: 'floor', start: 'a-floor:0' },
  { name: 'hollow', start: 'b-hollow:0' },
  { name: 'shrine', start: 'c-shrine:1' },
  { name: 'roots', start: 'd-roots:1' },
  { name: 'crown-base', start: 'e-crown:0' },
  { name: 'crown-lantern', start: 'e-crown:2' },
  { name: 'crown', start: 'e-crown:0', replay: 'biome-1-e-crown-clear', feet: 686 },
];

const COLUMN_WIDTH = 18;
/** Frames pooled per resting spot, this far apart, so the thorns' pulse and the gills' flicker average out of the read. A spot reached by replay is still climbing, so it reads its first frame only. */
const FRAMES = 6;
const FRAME_GAP_MS = 230;

/** Relative luminance of an sRGB colour, 0 to 1, for contrast ratios. */
const luminance = ([r, g, b]) => {
  const lin = (c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const ratio = (a, b) => Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;

/** Sample points on a half-tile grid of the column, as tiles: inside a solid, inside a thorn bed, or in open air well clear of both. */
function samplePoints(state) {
  const { camera, viewport, world } = state;
  const inside = (r, x, y, margin) => x > r.left + margin && x < r.right - margin && y > r.bottom + margin && y < r.top - margin;
  const beds = world.entities.hazards.map(({ rect }) => rect);
  const points = { fill: [], air: [], thorns: [] };
  const low = camera.y - viewport.visibleHeight / 2;
  for (let y = Math.ceil(low * 2) / 2 + 0.25; y < low + viewport.visibleHeight; y += 0.5) {
    for (let x = 0.25; x < COLUMN_WIDTH; x += 0.5) {
      if (beds.some((r) => inside(r, x, y, 0))) points.thorns.push({ x, y });
      else if (world.solids.some((r) => inside(r, x, y, 0.2))) points.fill.push({ x, y });
      else if (!world.solids.some((r) => inside(r, x, y, -0.8)) && !beds.some((r) => inside(r, x, y, -0.8))) points.air.push({ x, y });
    }
  }
  return points;
}

/** The screen pixel colours at each point, read from the screenshot. */
function readPoints(page, png, points, state, screen, scale) {
  const { viewport, camera } = state;
  const contentHeight = screen.height - viewport.letterbox.top - viewport.letterbox.bottom;
  const perTile = contentHeight / viewport.visibleHeight;
  const leftEdge = COLUMN_WIDTH / 2 - viewport.visibleWidth / 2;
  const px = ({ x, y }) => ({
    x: Math.round((x - leftEdge) * perTile * scale),
    y: Math.round((viewport.letterbox.top + (camera.y + viewport.visibleHeight / 2 - y) * perTile) * scale),
  });
  const pixels = Object.fromEntries(Object.entries(points).map(([kind, list]) => [kind, list.map(px)]));
  return page.evaluate(
    async ({ b64, pixels }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${b64}`;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const data = ctx.getImageData(0, 0, image.width, image.height).data;
      const at = ({ x, y }) => {
        const i = (Math.min(image.height - 1, Math.max(0, y)) * image.width + Math.min(image.width - 1, Math.max(0, x))) * 4;
        return [data[i], data[i + 1], data[i + 2]];
      };
      return Object.fromEntries(Object.entries(pixels).map(([kind, list]) => [kind, list.map(at)]));
    },
    { b64: png.toString('base64'), pixels },
  );
}

const quantile = (values, q) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? null : sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};

/**
 * How the playable read stands at one spot, as WCAG contrast ratios: open air against the ledges' fill (median and the
 * darkest tenth of the air), the brightest tenth of the thorn beds (their rims) against the air, and the air against
 * the beds' median (their dark silhouette).
 */
function readOf(colours) {
  const lum = Object.fromEntries(Object.entries(colours).map(([kind, list]) => [kind, list.map(luminance)]));
  const fill = quantile(lum.fill, 0.5);
  const air = quantile(lum.air, 0.5);
  const airDark = quantile(lum.air, 0.1);
  const thorn = quantile(lum.thorns, 0.9);
  const hex = (list) => {
    const mid = list.length === 0 ? null : [0, 1, 2].map((c) => quantile(list.map((p) => p[c]), 0.5));
    return mid === null ? null : `#${mid.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  };
  return {
    fill: hex(colours.fill),
    air: hex(colours.air),
    airOverFill: fill === null || air === null ? null : ratio(air, fill),
    darkAirOverFill: fill === null || airDark === null ? null : ratio(airDark, fill),
    thornOverAir: thorn === null || air === null ? null : ratio(thorn, air),
    airOverThorn: lum.thorns.length === 0 || air === null ? null : ratio(air, quantile(lum.thorns, 0.5)),
    samples: { fill: lum.fill.length, air: lum.air.length, thorns: lum.thorns.length },
  };
}

async function visit(page, port, spot) {
  await page.goto(`http://localhost:${port}/?world=biome-1&start=${spot.start}&play`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForFunction(() => window.__climb.getState().run.phase.kind === 'playing');
  if (spot.replay) {
    const json = readFileSync(new URL(`../replays/${spot.replay}.json`, import.meta.url), 'utf8');
    await page.evaluate((text) => window.__climb.loadReplay(text), json);
    await page.waitForFunction((y) => window.__climb.getState().player.pos.y >= y, spot.feet, { polling: 'raf', timeout: 90_000 });
  } else {
    await page.waitForTimeout(1500);
  }
}

/**
 * Screenshots Biome 1 at the same spots on every run, with the page's overlays hidden, and measures the playable read at
 * each, so palettes can be compared side by side. Passes when every spot reads: open air brighter than the ledges.
 */
async function colourTour({ page }, { outDir, device, port }) {
  const shots = [];
  const reads = {};
  for (const spot of SPOTS) {
    await visit(page, port, spot);
    await page.addStyleTag({ content: `${OVERLAYS.join(', ')} { visibility: hidden !important; }` });
    const scale = await page.evaluate(() => window.devicePixelRatio);
    const path = await shoot(page, outDir, `${spot.name}-${device}`);
    const pooled = { fill: [], air: [], thorns: [] };
    let first = null;
    for (let frame = 0; frame < (spot.replay ? 1 : FRAMES); frame++) {
      const state = await getState(page);
      first ??= state;
      const png = frame === 0 ? readFileSync(path) : await page.screenshot();
      const colours = await readPoints(page, png, samplePoints(state), state, page.viewportSize(), scale);
      for (const kind of Object.keys(pooled)) pooled[kind].push(...colours[kind]);
      await page.waitForTimeout(FRAME_GAP_MS);
    }
    reads[spot.name] = { feet: Math.round(first.player.pos.y), camera: Math.round(first.camera.y), ...readOf(pooled) };
    shots.push(path);
  }
  const pass = Object.values(reads).every(({ airOverFill }) => airOverFill !== null && airOverFill > 1);
  return { screenshot: shots.at(-1), shots, reads, pass };
}

export const colourScenarios = { 'colour-tour': colourTour };
