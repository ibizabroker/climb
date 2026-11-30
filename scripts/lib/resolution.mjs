import { join } from 'node:path';

/** Scaled by drawing-buffer pixels each frame to mimic a fill-bound GPU. */
const FULL_LOAD_MS = 40;
const BASELINE_MS = 4000;
const LOAD_MS = 14_000;
const RECOVER_LIMIT_MS = 45_000;
const SLOW_FRAME_MS = 25;

/** Logs canvas widths from inside rAF because getState clones the whole world on each call. */
function LOADED_FRAMES() {
  const raf = window.requestAnimationFrame.bind(window);
  const emu = { fullMs: 0, fullPx: 1, widths: [], gaps: [] };
  let last = 0;
  window.__emu = emu;
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      const canvas = document.querySelector('canvas');
      if (canvas) {
        const now = performance.now();
        if (last) emu.gaps.push({ at: now, gap: now - last });
        last = now;
        if (emu.widths.at(-1)?.width !== canvas.width) emu.widths.push({ at: now, width: canvas.width });
        const until = now + (emu.fullMs * canvas.width * canvas.height) / emu.fullPx;
        while (performance.now() < until);
      }
      callback(time);
    });
}

const p95 = (gaps) => {
  const sorted = gaps.map((g) => g.gap).sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)] ?? 0;
};
const round = (value) => Math.round(value * 100) / 100;

async function adaptiveRes(session, { outDir, device }) {
  const { page } = session;
  await page.waitForTimeout(BASELINE_MS);
  const base = await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const { pixelRatio, resolutionScale } = window.__climb.getState();
    window.__emu.fullPx = canvas.width * canvas.height;
    return { width: canvas.width, pixelRatio, resolutionScale, now: performance.now() };
  });
  if (base.resolutionScale !== 1) {
    return { inconclusive: true, reason: 'the scale was already below 1 before the load, so the host is too busy', base, pass: false };
  }
  await page.evaluate((ms) => (window.__emu.fullMs = ms), FULL_LOAD_MS);
  await page.waitForTimeout(LOAD_MS);
  const loaded = await page.evaluate(() => {
    window.__emu.fullMs = 0;
    return { now: performance.now(), scale: window.__climb.getState().resolutionScale };
  });
  const loadedShot = join(outDir, `${device}-adaptive-res-loaded.png`);
  await page.screenshot({ path: loadedShot });
  let recovered = null;
  for (let waited = 0; waited < RECOVER_LIMIT_MS && recovered === null; waited += 500) {
    await page.waitForTimeout(500);
    const scale = await page.evaluate(() => window.__climb.getState().resolutionScale);
    if (scale === 1) recovered = waited + 500;
  }
  const path = join(outDir, `${device}-adaptive-res.png`);
  await page.screenshot({ path });
  const { widths, gaps } = await page.evaluate(() => window.__emu);
  const scales = widths.map(({ at, width }) => ({ atS: round((at - base.now) / 1000), scale: round(width / base.width) }));
  const settledGaps = gaps.filter((g) => g.at > loaded.now - LOAD_MS / 2 && g.at < loaded.now);
  const loadGaps = gaps.filter((g) => g.at > base.now && g.at < base.now + 1000);
  const settledChanges = widths.filter((w) => w.at > loaded.now - LOAD_MS / 2 && w.at < loaded.now).length;
  const steppedDown = loaded.scale < 1;
  const settledSlowShare = settledGaps.filter((g) => g.gap > SLOW_FRAME_MS).length / Math.max(1, settledGaps.length);
  return {
    screenshot: path,
    loadedScreenshot: loadedShot,
    fullLoadMs: FULL_LOAD_MS,
    base: { width: base.width, pixelRatio: base.pixelRatio },
    loadedP95AtFull: round(p95(loadGaps)),
    scaleUnderLoad: loaded.scale,
    settledP95: round(p95(settledGaps)),
    settledSlowShare: round(settledSlowShare),
    settledChanges,
    recoveredAfterMs: recovered,
    scales,
    pass: steppedDown && settledChanges <= 2 && recovered !== null,
  };
}
adaptiveRes.initScript = LOADED_FRAMES;

export const resolutionScenarios = { 'adaptive-res': adaptiveRes };
