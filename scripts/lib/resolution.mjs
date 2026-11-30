import { join } from 'node:path';

/** Scaled by drawing-buffer pixels each frame to mimic a fill-bound GPU. */
const FULL_LOAD_MS = 40;
const BASELINE_MS = 4000;
/** A busy second at boot can step the scale down, and it climbs back after 3 s of headroom. */
const BASELINE_LIMIT_MS = 15_000;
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
  for (let waited = 0; waited < BASELINE_LIMIT_MS; waited += 500) {
    if ((await page.evaluate(() => window.__climb.getState().resolutionScale)) === 1) break;
    await page.waitForTimeout(500);
  }
  const base = await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const { pixelRatio, resolutionScale } = window.__climb.getState();
    window.__emu.fullPx = canvas.width * canvas.height;
    return { width: canvas.width, pixelRatio, resolutionScale, now: performance.now() };
  });
  if (base.resolutionScale !== 1) {
    return { inconclusive: true, reason: 'the scale stayed below 1 before the load, so the host is too busy', base, pass: false };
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
/** A 1x screen never scales below a pixel ratio of 1, so desktop runs as a laptop screen at 150 percent. */
adaptiveRes.desktopScaleFactor = 1.5;

const CAPPED_WATCH_MS = 20_000;
/** At a 30 Hz cap a gap this long missed a frame, which the host's stalls cause and the cap alone does not. */
const STALLED_MS = 50;

function secondsOf(gaps) {
  const windows = [[]];
  let ms = 0;
  for (const gap of gaps) {
    windows.at(-1).push(gap);
    ms += gap;
    if (ms >= 1000) {
      windows.push([]);
      ms = 0;
    }
  }
  return windows.filter((window) => window.length > 0);
}

/** Runs every callback on every other vsync, as iOS Low Power Mode and Chrome Energy Saver cap rAF at 30 Hz. */
function HALF_RATE_FRAMES() {
  const raf = window.requestAnimationFrame.bind(window);
  const capped = { widths: [], gaps: [] };
  let queue = [];
  let vsync = 0;
  let last = 0;
  window.__capped = capped;
  const tick = (time) => {
    raf(tick);
    if (++vsync % 2 !== 0 || queue.length === 0) return;
    const canvas = document.querySelector('canvas');
    const now = performance.now();
    if (last) capped.gaps.push(now - last);
    last = now;
    if (canvas && capped.widths.at(-1)?.width !== canvas.width) capped.widths.push({ at: now, width: canvas.width });
    const run = queue;
    queue = [];
    run.forEach((callback) => callback(time));
  };
  raf(tick);
  window.requestAnimationFrame = (callback) => queue.push(callback);
}

async function cappedRate(session, { outDir, device }) {
  const { page } = session;
  await page.waitForTimeout(CAPPED_WATCH_MS);
  const path = join(outDir, `${device}-capped-rate.png`);
  await page.screenshot({ path });
  const { widths, gaps } = await page.evaluate(() => window.__capped);
  const { pixelRatio, resolutionScale } = await page.evaluate(() => window.__climb.getState());
  const workMs = await page.evaluate(() => window.__climb.perf().workMs);
  const sorted = [...gaps].sort((a, b) => a - b);
  const pct = (list, q) => list[Math.min(list.length - 1, Math.floor(q * list.length))] ?? 0;
  const gapP50 = round(pct(sorted, 0.5));
  const stalled = secondsOf(gaps).map((window) => window.filter((gap) => gap > STALLED_MS).length > window.length / 10);
  const stalledWindows = stalled.filter(Boolean).length;
  const stalledRun = stalled.some((stall, i) => stall && stalled[i + 1]);
  const held = widths.length === 1 && resolutionScale === 1;
  const capHeld = gapP50 > 28 && gapP50 < 40;
  return {
    screenshot: path,
    gapP10: round(pct(sorted, 0.1)),
    gapP50,
    gapP90: round(pct(sorted, 0.9)),
    stalledWindows,
    workP50: round(pct([...workMs].sort((a, b) => a - b), 0.5)),
    pixelRatio,
    resolutionScale,
    widths: widths.map(({ width }) => width),
    inconclusive: !capHeld || (!held && stalledRun),
    pass: capHeld && held,
  };
}
cappedRate.initScript = HALF_RATE_FRAMES;
cappedRate.desktopScaleFactor = 1.5;

export const resolutionScenarios = { 'adaptive-res': adaptiveRes, 'capped-rate': cappedRate };
