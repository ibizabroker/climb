import { readFileSync } from 'node:fs';
import { openPage, parseArgs } from './lib/browser.mjs';
import { controlPageHtml } from './lib/control-page.mjs';

const SAMPLE_MS = 10_000;
const WARMUP_MS = 2_000;
const MAX_PIXEL_RATIO = 2;

function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

function round(n) {
  return n === null ? null : Math.round(n * 1000) / 1000;
}

function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    n: sorted.length,
    p50: round(percentile(sorted, 50)),
    p95: round(percentile(sorted, 95)),
    p99: round(percentile(sorted, 99)),
  };
}

function median(values) {
  return round(percentile([...values].sort((a, b) => a - b), 50));
}

function lastWindow(values, windowMs) {
  let total = 0;
  let start = values.length;
  while (start > 0 && total < windowMs) {
    start--;
    total += values[start];
  }
  return start;
}

const { flags } = parseArgs(process.argv.slice(2), {
  valueFlags: ['device', 'port', 'cpu-throttle', 'runs', 'replay', 'query', 'climb', 'min-fps'],
  boolFlags: ['control', 'head-only'],
});
const device = flags.device ?? 'desktop';
const port = flags.port ?? 5173;
const cpuThrottle = flags['cpu-throttle'] ? Number(flags['cpu-throttle']) : 1;
const runs = flags.runs ? Number(flags.runs) : 5;
if (!Number.isFinite(cpuThrottle) || cpuThrottle < 1) {
  console.error(`--cpu-throttle must be a number of at least 1, got "${flags['cpu-throttle']}"`);
  process.exit(2);
}
if (!Number.isInteger(runs) || runs < 1) {
  console.error(`--runs must be a positive integer, got "${flags.runs}"`);
  process.exit(2);
}
if (flags.climb && (flags.control || flags['head-only'] || flags.replay)) {
  console.error('--climb plays its own replay on the game page only, so it takes no --control, --head-only or --replay');
  process.exit(2);
}
if (flags.control && flags['head-only']) {
  console.error('--control and --head-only exclude each other');
  process.exit(2);
}

async function readGameCanvas() {
  const session = await openPage({ device, port, cpuThrottle: 1 });
  try {
    return await session.page.evaluate((maxRatio) => {
      const rect = document.querySelector('canvas').getBoundingClientRect();
      return {
        top: rect.top,
        width: rect.width,
        height: rect.height,
        pixelRatio: Math.min(window.devicePixelRatio, maxRatio),
      };
    }, MAX_PIXEL_RATIO);
  } finally {
    await session.close();
  }
}

async function sampleOnce(side, controlHtml) {
  const session = await openPage({
    device,
    port,
    cpuThrottle,
    html: side === 'control' ? controlHtml : undefined,
    query: flags.query,
  });
  try {
    if (side === 'head' && flags.replay) {
      const text = readFileSync(flags.replay, 'utf8');
      await session.page.evaluate((json) => window.__climb.loadReplay(json), text);
    }
    await session.page.waitForTimeout(WARMUP_MS);
    await session.page.waitForTimeout(SAMPLE_MS);
    const [samples, renderer] = await Promise.all([
      session.page.evaluate(() => window.__climb.perf()),
      session.page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl');
        const info = gl?.getExtension('WEBGL_debug_renderer_info');
        return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unavailable';
      }),
    ]);
    const scene =
      side === 'head'
        ? await session.page.evaluate(() => {
            const { drawCalls, triangles, parseMs, player, meter } = window.__climb.getState();
            return { drawCalls, triangles, parseMs, height: meter.height, mode: player.mode.kind };
          })
        : undefined;
    const start = lastWindow(samples.frameMs, SAMPLE_MS);
    const stepped = samples.stepMs.slice(start).filter((_, i) => samples.stepsPerFrame[start + i] > 0);
    return {
      side,
      renderer,
      frameMs: summarize(samples.frameMs.slice(start)),
      workMs: summarize(samples.workMs.slice(start)),
      stepMs: summarize(stepped),
      maxStepsPerFrame: Math.max(0, ...samples.stepsPerFrame.slice(start)),
      scene,
      consoleErrors: session.consoleErrors,
    };
  } finally {
    await session.close();
  }
}

/**
 * How many frames the climb watcher lets pass between reads of the page. A read is a `getState()`, which structuredClones
 * the whole state, so it usually costs a millisecond or two and 11 to 17 ms at the tail. The frame after a slow read is
 * tagged so a long gap there is not blamed on the game.
 */
const CLIMB_READ_EVERY = 30;
const CLIMB_BAND_TILES = 50;
const CLIMB_WORST = 8;
const STEP_HZ = 120;
/** A host at load average 80 still held 59.2 fps, so 58 fails a real regression and not a busy machine. */
const CLIMB_MIN_FPS = 58;
/** Normal drift between the watcher's clock and the game's own frame samples is 7 to 8 ms, and a read costs up to 17 ms. Past 20 ms the two have lost alignment and the heights are not trustworthy. */
const CLIMB_MAX_DRIFT_MS = 20;
const CLIMB_SLOW_READ_MS = 2;

/**
 * Runs in the page. Every `readEvery` frames it takes the game's own samples for the frames since the last read and
 * tags them with the height at that read (up to `readEvery` frames, about 0.5 s, after the frame itself), until the climb finishes or the replay runs out.
 */
function watchClimbFrames({ readEvery, limitMs, slowReadMs }) {
  return new Promise((resolve) => {
    const frames = [];
    let since = 0;
    let lastRead = null;
    let worstDriftMs = 0;
    let worstReadMs = 0;
    let lastReadMs = 0;
    const startedAt = performance.now();
    const read = (now) => {
      const { frameMs, workMs, stepsPerFrame } = window.__climb.perf();
      const { meter, app, replay } = window.__climb.getState();
      let gaps = 0;
      for (let i = frameMs.length - since; i < frameMs.length; i++) {
        const first = i === frameMs.length - since;
        frames.push([frameMs[i], workMs[i], stepsPerFrame[i], meter.height, first && lastReadMs > slowReadMs]);
        gaps += frameMs[i];
      }
      if (lastRead !== null) worstDriftMs = Math.max(worstDriftMs, Math.abs(now - lastRead - gaps));
      lastRead = now;
      since = 0;
      lastReadMs = performance.now() - now;
      worstReadMs = Math.max(worstReadMs, lastReadMs);
      return { app, replay: replay.mode, height: meter.height, top: meter.top };
    };
    const frame = (now) => {
      since++;
      if (since >= readEvery) {
        const at = read(now);
        if (at.app === 'finished' || at.replay !== 'playing' || now - startedAt > limitMs) {
          resolve({ frames, end: at, worstDriftMs, worstReadMs });
          return;
        }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

function climbRun(frames) {
  const gaps = frames.map(([gap]) => gap);
  const totalMs = gaps.reduce((sum, gap) => sum + gap, 0);
  const bands = new Map();
  for (const [gap, , , height] of frames) {
    const from = Math.floor(height / CLIMB_BAND_TILES) * CLIMB_BAND_TILES;
    const band = bands.get(from) ?? { from, gaps: [] };
    band.gaps.push(gap);
    bands.set(from, band);
  }
  return {
    fps: round((frames.length * 1000) / totalMs),
    frameMs: { ...summarize(gaps), max: round(Math.max(...gaps)) },
    over25: gaps.filter((gap) => gap > 25).length,
    over33: gaps.filter((gap) => gap > 33).length,
    workMs: summarize(frames.map(([, work]) => work)),
    worst: [...frames]
      .sort((a, b) => b[0] - a[0])
      .slice(0, CLIMB_WORST)
      .map(([gap, work, steps, height, afterSlowRead]) => ({
        gapMs: round(gap),
        workMs: round(work),
        steps,
        heightNear: height,
        afterSlowRead,
      })),
    bands: [...bands.values()]
      .sort((a, b) => a.from - b.from)
      .map(({ from, gaps: band }) => ({
        tiles: `${from}-${from + CLIMB_BAND_TILES}`,
        fps: round((band.length * 1000) / band.reduce((sum, gap) => sum + gap, 0)),
        p95: summarize(band).p95,
        over25: band.filter((gap) => gap > 25).length,
      })),
  };
}

/** Plays a committed replay to its end in the real page, at real time, and reports every frame of the climb. */
async function measureClimb(name) {
  const text = readFileSync(new URL(`./replays/${name}.json`, import.meta.url), 'utf8');
  const replay = JSON.parse(text);
  const steps = replay.frames.reduce((sum, [count]) => sum + count, 0);
  const query = new URLSearchParams(flags.query ?? '');
  query.set('world', replay.world);
  const results = [];
  for (let run = 1; run <= runs; run++) {
    const session = await openPage({ device, port, cpuThrottle, query: query.toString() });
    try {
      await session.page.waitForTimeout(WARMUP_MS);
      await session.page.evaluate((json) => window.__climb.loadReplay(json), text);
      const watched = await session.page.evaluate(watchClimbFrames, {
        readEvery: CLIMB_READ_EVERY,
        limitMs: (steps / STEP_HZ) * 1000 * 2,
        slowReadMs: CLIMB_SLOW_READ_MS,
      });
      const { quality, pixelRatio } = await session.page.evaluate(() => window.__climb.getState());
      const result = {
        run,
        device,
        cpuThrottle,
        replay: name,
        quality,
        pixelRatio,
        frames: watched.frames.length,
        seconds: round(watched.frames.reduce((sum, [gap]) => sum + gap, 0) / 1000),
        end: watched.end,
        worstDriftMs: round(watched.worstDriftMs),
        worstReadMs: round(watched.worstReadMs),
        ...climbRun(watched.frames),
        consoleErrors: session.consoleErrors,
      };
      results.push(result);
      console.log(JSON.stringify(result));
      console.log(
        `run ${run} ${result.fps} fps over ${result.seconds} s to height ${result.end.height}/${result.end.top}, ` +
          `gap p50/p95/p99 ${result.frameMs.p50}/${result.frameMs.p95}/${result.frameMs.p99} ms, ` +
          `>25 ms ${result.over25}, >33 ms ${result.over33}, worst (height within ~0.5 s) ${result.worst.map((w) => `${w.heightNear}:${w.gapMs}${w.afterSlowRead ? '*' : ''}`).join(' ')}, * = right after a read over ${CLIMB_SLOW_READ_MS} ms`,
      );
    } finally {
      await session.close();
    }
  }
  const spread = (pick) => {
    const values = results.map(pick);
    return { median: median(values), min: Math.min(...values), max: Math.max(...values) };
  };
  const summary = {
    device,
    replay: name,
    runs,
    fps: spread((r) => r.fps),
    gapP50: spread((r) => r.frameMs.p50),
    gapP95: spread((r) => r.frameMs.p95),
    gapP99: spread((r) => r.frameMs.p99),
    over25: spread((r) => r.over25),
    over33: spread((r) => r.over33),
    finished: results.every((r) => r.end.app === 'finished'),
    consoleErrors: results.flatMap((r) => r.consoleErrors),
  };
  const failures = [];
  if (!summary.finished) failures.push('the climb did not finish');
  if (summary.consoleErrors.length > 0) failures.push(`${summary.consoleErrors.length} console errors`);
  for (const r of results) {
    if (r.fps < minFps) failures.push(`run ${r.run} held ${r.fps} fps, below the ${minFps} fps floor`);
    if (r.worstDriftMs > CLIMB_MAX_DRIFT_MS) {
      failures.push(`run ${r.run} watcher drift ${r.worstDriftMs} ms exceeds ${CLIMB_MAX_DRIFT_MS} ms, so its heights are not trustworthy`);
    }
  }
  summary.failures = failures;
  console.log(JSON.stringify(summary));
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  return failures.length === 0 ? 0 : 1;
}

const minFps = flags['min-fps'] ? Number(flags['min-fps']) : CLIMB_MIN_FPS;
if (!Number.isFinite(minFps) || minFps <= 0) {
  console.error(`--min-fps must be a positive number, got "${flags['min-fps']}"`);
  process.exit(2);
}
if (flags['min-fps'] && !flags.climb) {
  console.error('--min-fps gates --climb runs only');
  process.exit(2);
}
if (flags.climb) process.exit(await measureClimb(flags.climb));

const sides = flags.control ? ['control'] : flags['head-only'] ? ['head'] : ['head', 'control'];
const controlHtml = sides.includes('control') ? controlPageHtml(await readGameCanvas()) : undefined;

const results = { head: [], control: [] };
for (let run = 1; run <= runs; run++) {
  for (const side of sides) {
    const result = await sampleOnce(side, controlHtml);
    results[side].push(result);
    console.log(JSON.stringify({ run, device, cpuThrottle, ...result }));
    console.log(
      `run ${run} ${side} frame p50/p95/p99 ${result.frameMs.p50}/${result.frameMs.p95}/${result.frameMs.p99} ms, ` +
        `work p95 ${result.workMs.p95} ms, step p50/p99 ${result.stepMs.p50}/${result.stepMs.p99} ms, ` +
        `max steps ${result.maxStepsPerFrame}`,
    );
  }
}

const summary = { device, cpuThrottle, runs, renderer: (results.head[0] ?? results.control[0]).renderer };
for (const side of sides) {
  const list = results[side];
  summary[side] = {
    medianFrameP95: median(list.map((r) => r.frameMs.p95)),
    framesP95Range: [Math.min(...list.map((r) => r.frameMs.p95)), Math.max(...list.map((r) => r.frameMs.p95))],
    medianWorkP95: median(list.map((r) => r.workMs.p95)),
    maxWorkP95: Math.max(...list.map((r) => r.workMs.p95)),
    medianStepP99: median(list.map((r) => r.stepMs.p99)),
    maxStepsPerFrame: Math.max(...list.map((r) => r.maxStepsPerFrame)),
    consoleErrors: list.flatMap((r) => r.consoleErrors),
  };
}
if (sides.length === 2) {
  summary.deltaMedianFrameP95 = round(summary.head.medianFrameP95 - summary.control.medianFrameP95);
}
console.log(JSON.stringify(summary));
const lines = sides.map(
  (side) => `${side} median frame p95 ${summary[side].medianFrameP95} ms (range ${summary[side].framesP95Range.join(' to ')})`,
);
if (sides.length === 2) lines.push(`delta ${summary.deltaMedianFrameP95} ms`);
console.log(`${device} x${cpuThrottle}, ${runs} runs, GL ${summary.renderer}\n${lines.join('\n')}`);
