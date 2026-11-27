import { parseArgs, openPage } from './lib/browser.mjs';

const SAMPLE_MS = 10_000;
const WARMUP_MS = 2_000;
const FRAME_BUDGET_MS = 16.7;

function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const round = (n) => (n === null ? null : Math.round(n * 1000) / 1000);
  return {
    n: sorted.length,
    p50: round(percentile(sorted, 50)),
    p95: round(percentile(sorted, 95)),
    p99: round(percentile(sorted, 99)),
  };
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

const { flags } = parseArgs(process.argv.slice(2));
const device = flags.device ?? 'desktop';
const port = flags.port ?? 5173;
const cpuThrottle = flags['cpu-throttle'] ? Number(flags['cpu-throttle']) : 1;

const session = await openPage({ device, port, cpuThrottle });
try {
  await session.page.waitForTimeout(WARMUP_MS);
  await session.page.evaluate(() => window.__climb.perf());
  await session.page.waitForTimeout(SAMPLE_MS);
  const samples = await session.page.evaluate(() => window.__climb.perf());

  const start = lastWindow(samples.frameMs, SAMPLE_MS);
  const frame = summarize(samples.frameMs.slice(start));
  const work = summarize(samples.workMs.slice(start));
  const step = summarize(samples.stepMs.slice(-Math.round((SAMPLE_MS / 1000) * 120)));

  const result = {
    device,
    cpuThrottle,
    frameMs: frame,
    workMs: work,
    stepMs: step,
    maxStepsPerFrame: samples.maxStepsPerFrame,
    frameP95WithinBudget: frame.p95 !== null && frame.p95 <= FRAME_BUDGET_MS,
    consoleErrors: session.consoleErrors,
  };
  console.log(JSON.stringify(result));
  console.log(
    `${device} x${cpuThrottle} frame p50/p95/p99 ${frame.p50}/${frame.p95}/${frame.p99} ms, ` +
      `work p95 ${work.p95} ms, step p99 ${step.p99} ms`,
  );
} finally {
  await session.close();
}
