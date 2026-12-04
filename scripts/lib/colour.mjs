import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getState } from './movement.mjs';
import { OVERLAYS } from './umbo.mjs';

/**
 * Where the tour stops in Biome 1: the floor, one resting lantern per band, the gauntlet under the crown, and the
 * crown itself, reached by playing the crown section's clear replay to the shrine.
 */
const BIOME_1_SPOTS = [
  { name: 'floor', start: 'a-floor:0' },
  { name: 'hollow', start: 'b-hollow:0' },
  { name: 'shrine', start: 'c-shrine:1' },
  { name: 'roots', start: 'd-roots:1' },
  { name: 'crown-base', start: 'e-crown:0' },
  { name: 'crown-lantern', start: 'e-crown:5' },
  { name: 'crown', start: 'e-crown:0', replay: 'biome-1-e-crown-clear', feet: 834 },
];

/** Where the tour stops in Biome 2's colours: the floor and the eight rests of the proving column, two or three stops to a band. */
const CANOPY_SPOTS = ['dusk-floor', 'dusk', 'rose-low', 'rose', 'honey-low', 'honey', 'honey-high', 'amber', 'amber-gate'].map((name, index) => ({
  name: `canopy-${name}`,
  start: `proving-canopy:${index}`,
}));

const COLUMN_WIDTH = 18;
/** Frames pooled per spot, this far apart, so the thorns' pulse and the gills' flicker average out of the read. */
const FRAMES = 6;
const FRAME_GAP_MS = 230;

/** Relative luminance of an sRGB colour, 0 to 1, for contrast ratios. */
const luminance = ([r, g, b]) => {
  const lin = (c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
/** The WCAG contrast of `a` over `b`, below 1 when `a` is the darker. */
const ratio = (a, b) => Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100;

/** A point inside a spine, by its barycentric weights on the tip and the two base corners. */
const at = ({ tip, left, right }, t, l) => ({ x: tip[0] * t + left[0] * l + right[0] * (1 - t - l), y: tip[1] * t + left[1] * l + right[1] * (1 - t - l) });
/** How far along a spine, from its base to its tip, its rim and its body are sampled. Near the tip the rim fills the spine. */
const RIM_ALONG = [0.2, 0.4, 0.6];
const BODY_ALONG = [0.1, 0.25];
/**
 * How far in from a side the rim is sampled, in barycentric weight. The shader's rim is brightest at the side and fades
 * out by 0.24, and a pixel on the side itself blends with the air, so each rim site reads the brightest of these.
 */
const RIM_DEPTHS = [0.07, 0.1, 0.14];

/**
 * Sample points, as tiles: inside a solid and in open air well clear of solids and thorn beds, on a half-tile grid of
 * the column, and on each spine the thorns mesh draws, from `spines` in src/render/thorns.ts: deep inside it for its
 * dark body, and just inside its two lit sides for its rim. Each rim site is `RIM_DEPTHS.length` points in a row.
 */
function samplePoints(state, thorns) {
  const { camera, viewport, world } = state;
  const inside = (r, x, y, margin) => x > r.left + margin && x < r.right - margin && y > r.bottom + margin && y < r.top - margin;
  const beds = world.entities.hazards.map(({ rect }) => rect);
  const points = { fill: [], air: [], spine: [], rim: [] };
  const low = camera.y - viewport.visibleHeight / 2;
  const seen = ({ tip, left, right }) => [tip, left, right].every(([, y]) => y > low && y < low + viewport.visibleHeight);
  for (let y = Math.ceil(low * 2) / 2 + 0.25; y < low + viewport.visibleHeight; y += 0.5) {
    for (let x = 0.25; x < COLUMN_WIDTH; x += 0.5) {
      if (beds.some((r) => inside(r, x, y, -0.8))) continue;
      if (world.solids.some((r) => inside(r, x, y, 0.2))) points.fill.push({ x, y });
      else if (!world.solids.some((r) => inside(r, x, y, -0.8))) points.air.push({ x, y });
    }
  }
  for (const spine of thorns.filter(seen)) {
    for (const t of BODY_ALONG) points.spine.push(at(spine, t, (1 - t) / 2));
    for (const t of RIM_ALONG) {
      for (const depth of RIM_DEPTHS) points.rim.push(at(spine, t, depth));
      for (const depth of RIM_DEPTHS) points.rim.push(at(spine, t, 1 - t - depth));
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
    x: Math.floor((x - leftEdge) * perTile * scale),
    y: Math.floor((viewport.letterbox.top + (camera.y + viewport.visibleHeight / 2 - y) * perTile) * scale),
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
 * darkest tenth of the air), the spines' rims (each site's brightest point) against the air, and the air against the
 * spines' bodies, each a median.
 * `spineHits` is the share of body samples darker than the darkest tenth of the air: how many landed on a spine.
 */
function readOf(colours) {
  const lum = Object.fromEntries(Object.entries(colours).map(([kind, list]) => [kind, list.map(luminance)]));
  const fill = quantile(lum.fill, 0.5);
  const air = quantile(lum.air, 0.5);
  const airDark = quantile(lum.air, 0.1);
  const sites = Array.from({ length: lum.rim.length / RIM_DEPTHS.length }, (_, k) => Math.max(...lum.rim.slice(k * RIM_DEPTHS.length, (k + 1) * RIM_DEPTHS.length)));
  const rim = quantile(sites, 0.5);
  const spine = quantile(lum.spine, 0.5);
  const hex = (list) => {
    const mid = list.length === 0 ? null : [0, 1, 2].map((c) => quantile(list.map((p) => p[c]), 0.5));
    return mid === null ? null : `#${mid.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  };
  return {
    fill: hex(colours.fill),
    air: hex(colours.air),
    airOverFill: fill === null || air === null ? null : ratio(air, fill),
    darkAirOverFill: fill === null || airDark === null ? null : ratio(airDark, fill),
    rimOverAir: rim === null || air === null ? null : ratio(rim, air),
    airOverSpine: spine === null || air === null ? null : ratio(air, spine),
    spineHits: spine === null || airDark === null ? null : Math.round((lum.spine.filter((l) => l < airDark).length / lum.spine.length) * 100) / 100,
    samples: Object.fromEntries(Object.entries(lum).map(([kind, list]) => [kind, list.length])),
  };
}

async function visit(page, port, world, spot) {
  await page.goto(`http://localhost:${port}/?world=${world}&start=${spot.start}&play`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForFunction(() => window.__climb.getState().run.phase.kind === 'playing');
  if (spot.replay) {
    const json = readFileSync(new URL(`../replays/${spot.replay}.json`, import.meta.url), 'utf8');
    await page.evaluate((text) => window.__climb.loadReplay(text), json);
    await page.waitForFunction((y) => window.__climb.getState().player.pos.y >= y, spot.feet, { polling: 'raf', timeout: 180_000 });
  }
  await page.waitForTimeout(1500);
}

/**
 * A screenshot and the state of the frame it shows. The camera is read before and after the shot, and a shot taken
 * while it moved is thrown away, since its pixels and the state would disagree on where the column is.
 */
async function steadyShot(page) {
  for (let tries = 0; tries < 40; tries++) {
    const state = await getState(page);
    const png = await page.screenshot();
    const after = await page.evaluate(() => window.__climb.getState().camera.y);
    if (after === state.camera.y) return { state, png };
    await page.waitForTimeout(250);
  }
  throw new Error('the camera never held still for a screenshot');
}

/** The spines the thorns mesh draws, from the renderer's own geometry, served by the dev server. */
const spinesOf = (page) =>
  page.evaluate(async () => {
    const { spines } = await import('/src/render/thorns.ts');
    const { world } = window.__climb.getState();
    return spines(world.entities.hazards, world.solids);
  });

/**
 * Screenshots a world at the same spots on every run, with the page's overlays hidden, and measures the playable read at
 * each, so palettes can be compared side by side. Passes when every spot reads: the ledges darker than even the
 * darkest tenth of the open air.
 */
const tourOf = (world, spots) => async ({ page }, { outDir, device, port }) => {
  const shots = [];
  const reads = {};
  for (const spot of spots) {
    await visit(page, port, world, spot);
    // The crown's replay ends the run at the top, and the end card's dark veil would dim the read.
    await page.addStyleTag({ content: `${[...OVERLAYS, '.card'].join(', ')} { visibility: hidden !important; }` });
    const scale = await page.evaluate(() => window.devicePixelRatio);
    const thorns = await spinesOf(page);
    const path = join(outDir, `${spot.name}-${device}.png`);
    const pooled = { fill: [], air: [], spine: [], rim: [] };
    let first = null;
    for (let frame = 0; frame < FRAMES; frame++) {
      const { state, png } = await steadyShot(page);
      if (first === null) {
        first = state;
        writeFileSync(path, png);
      }
      const colours = await readPoints(page, png, samplePoints(state, thorns), state, page.viewportSize(), scale);
      for (const kind of Object.keys(pooled)) pooled[kind].push(...colours[kind]);
      await page.waitForTimeout(FRAME_GAP_MS);
    }
    reads[spot.name] = { feet: Math.round(first.player.pos.y), camera: Math.round(first.camera.y), ...readOf(pooled) };
    shots.push(path);
  }
  const pass = Object.values(reads).every(({ darkAirOverFill }) => darkAirOverFill !== null && darkAirOverFill > 1);
  return { screenshot: shots.at(-1), shots, reads, pass };
};

export const colourScenarios = {
  'colour-tour': tourOf('biome-1', BIOME_1_SPOTS),
  'canopy-colour-tour': tourOf('proving-canopy', CANOPY_SPOTS),
};
