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
  valueFlags: ['device', 'port', 'cpu-throttle', 'runs', 'replay', 'query'],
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
