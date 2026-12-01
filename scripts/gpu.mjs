import { readFileSync } from 'node:fs';
import { openPage, parseArgs } from './lib/browser.mjs';

const BAND_TILES = 50;
const READ_EVERY = 30;
const WARMUP_MS = 2_000;
const STEP_HZ = 120;
/** Frames each config holds before the next takes over. */
const BLOCK_FRAMES = 15;

/**
 * Runs in the page before the game. Times the GPU work of every animation frame with EXT_disjoint_timer_query_webgl2.
 * `configs` are lists of object names; the page cycles through them every `block` frames, hiding that config's objects
 * in every three.js scene (found through the devtools hook three.js calls on each new scene). Each config sees the same
 * heights and the same load from other processes on the GPU, so a layer's cost reads as the drop while it is hidden.
 */
function GPU_TIMER(configs, block) {
  const scenes = [];
  window.__THREE_DEVTOOLS__ = new EventTarget();
  window.__THREE_DEVTOOLS__.addEventListener('observe', (event) => {
    if (event.detail.isScene) scenes.push(event.detail);
  });
  const names = new Set(configs.flat());
  const found = new Set();
  let config = 0;
  let frameIndex = -1;
  let lastTime = null;
  const hideNamed = () => {
    for (const scene of scenes) {
      scene.traverse((object) => {
        if (!names.has(object.name) || found.has(object)) return;
        found.add(object);
        let visible = object.visible;
        Object.defineProperty(object, 'visible', {
          get: () => visible && !configs[config].includes(object.name),
          set: (value) => {
            visible = value;
          },
        });
      });
    }
  };

  const getContext = HTMLCanvasElement.prototype.getContext;
  let gl = null;
  let ext = null;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const context = getContext.call(this, type, ...rest);
    if (type === 'webgl2' && context && !gl) {
      gl = context;
      ext = context.getExtension('EXT_disjoint_timer_query_webgl2');
    }
    return context;
  };

  const raf = window.requestAnimationFrame.bind(window);
  const pending = [];
  const byFrame = new Map();
  window.__gpu = { supported: () => ext !== null, frames: [], disjoint: 0, found: () => [...found].map((o) => o.name), height: 0, raf };
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      if (!ext) return callback(time);
      hideNamed();
      if (time !== lastTime) {
        lastTime = time;
        config = Math.floor(++frameIndex / block) % configs.length;
      }
      const query = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      try {
        callback(time);
      } finally {
        // A callback that throws still ends its query, so the next frame's beginQuery does not fail; the error
        // reaches the page and fails the run.
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        pending.push({ query, time, height: window.__gpu.height, config });
      }
      // A disjoint event spoils every query in flight, so none of them is read.
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        window.__gpu.disjoint += pending.length;
        for (const { query: spoiled } of pending) gl.deleteQuery(spoiled);
        pending.length = 0;
        return;
      }
      while (pending.length > 0 && gl.getQueryParameter(pending[0].query, gl.QUERY_RESULT_AVAILABLE)) {
        const done = pending.shift();
        const ns = gl.getQueryParameter(done.query, gl.QUERY_RESULT);
        gl.deleteQuery(done.query);
        // Every rAF callback of one animation frame shares its timestamp, so they add up to that frame's GPU time.
        const frame = byFrame.get(done.time);
        if (frame) frame[0] += ns / 1e6;
        else {
          const row = [ns / 1e6, done.height, done.config];
          byFrame.set(done.time, row);
          window.__gpu.frames.push(row);
        }
      }
    });
}

/** Plays the replay to its end, reading the height every few frames so each frame's GPU time lands in its band. */
function playToEnd({ readEvery, limitMs }) {
  return new Promise((resolve) => {
    const started = performance.now();
    let n = 0;
    const tick = (now) => {
      if (++n % readEvery === 0) {
        const { meter, app, replay } = window.__climb.getState();
        window.__gpu.height = meter.height;
        if (app === 'finished' || replay.mode !== 'playing' || now - started > limitMs) {
          resolve({ app, height: meter.height });
          return;
        }
      }
      window.__gpu.raf(tick);
    };
    window.__gpu.raf(tick);
  });
}

function percentile(sorted, p) {
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1))];
}

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const round = (n) => Math.round(n * 100) / 100;
  return { n: sorted.length, p50: round(percentile(sorted, 50)), p95: round(percentile(sorted, 95)), p99: round(percentile(sorted, 99)) };
}

const { flags } = parseArgs(process.argv.slice(2), { valueFlags: ['device', 'port', 'runs', 'climb', 'ablate', 'query', 'block', 'seconds', 'against'] });
const seconds = flags.seconds ? Number(flags.seconds) : null;
const device = flags.device ?? 'laptop';
const port = flags.port ?? 5173;
const runs = Number(flags.runs ?? 1);
const block = Number(flags.block ?? BLOCK_FRAMES);
const name = flags.climb ?? 'biome-1-clear';
/** Config 0 hides nothing. `--ablate "a,b;c"` adds a config hiding a and b, and one hiding c. */
const configs = [[], ...(flags.ablate ? flags.ablate.split(';').map((group) => group.split(',').filter(Boolean)) : [])];
const label = (config) => (config.length === 0 ? 'all drawn' : `-${config.join(',-')}`);
const text = readFileSync(new URL(`./replays/${name}.json`, import.meta.url), 'utf8');
const replay = JSON.parse(text);
const steps = replay.frames.reduce((sum, [count]) => sum + count, 0);
const query = new URLSearchParams(flags.query ?? '');
query.set('world', replay.world);

const bandOf = (height) => Math.floor(height / BAND_TILES) * BAND_TILES;
const failures = [];

async function measure(port, run) {
  const initScript = { content: `(${GPU_TIMER})(${JSON.stringify(configs)}, ${block})` };
  const session = await openPage({ device, port, query: query.toString(), initScript });
  try {
    await session.page.waitForTimeout(WARMUP_MS);
    if (!(await session.page.evaluate(() => window.__gpu.supported()))) throw new Error('EXT_disjoint_timer_query_webgl2 is not available');
    await session.page.evaluate((json) => window.__climb.loadReplay(json), text);
    const end = await session.page.evaluate(playToEnd, { readEvery: READ_EVERY, limitMs: seconds === null ? (steps / STEP_HZ) * 1000 * 2 : seconds * 1000 });
    const { frames, disjoint, found } = await session.page.evaluate(() => ({ ...window.__gpu, found: window.__gpu.found() }));
    const { pixelRatio, quality } = await session.page.evaluate(() => window.__climb.getState());
    const missing = configs.flat().filter((n) => !found.includes(n));
    if (missing.length > 0) failures.push(`run ${run}: no object named ${[...new Set(missing)].join(', ')}`);
    if (seconds === null && end.app !== 'finished') failures.push(`run ${run}: the climb did not finish (height ${end.height})`);
    if (session.consoleErrors.length > 0) failures.push(`run ${run}: ${session.consoleErrors.join(' | ')}`);
    const result = {
      run,
      port,
      device,
      pixelRatio,
      quality,
      disjoint,
      configs: configs.map((config, c) => {
        const mine = frames.filter((f) => f[2] === c);
        const bands = new Map();
        for (const [ms, height] of mine) bands.set(bandOf(height), [...(bands.get(bandOf(height)) ?? []), ms]);
        return {
          hidden: config,
          gpuMs: stats(mine.map(([ms]) => ms)),
          bands: [...bands].sort((a, b) => a[0] - b[0]).map(([from, ms]) => ({ tiles: `${from}-${from + BAND_TILES}`, ...stats(ms) })),
        };
      }),
    };
    console.log(JSON.stringify(result));
    const base = result.configs[0];
    console.log(`run ${run} on port ${port}, ${device} at ratio ${pixelRatio} on ${quality}, ${disjoint} timings dropped as disjoint, GPU ms per frame:`);
    for (const c of result.configs) {
      const delta = c === base ? '' : `, p50 ${(c.gpuMs.p50 - base.gpuMs.p50).toFixed(2)} p95 ${(c.gpuMs.p95 - base.gpuMs.p95).toFixed(2)} vs all drawn`;
      console.log(`  ${label(c.hidden)}: p50 ${c.gpuMs.p50} p95 ${c.gpuMs.p95} p99 ${c.gpuMs.p99} (${c.gpuMs.n} frames)${delta}`);
    }
    console.log(`  bands, p50/p95 per config in order:`);
    for (const { tiles } of base.bands) {
      const cells = result.configs.map((c) => c.bands.find((b) => b.tiles === tiles)).map((b) => (b ? `${b.p50}/${b.p95}` : '-'));
      console.log(`  ${tiles.padStart(7)}: ${cells.join('  ')}`);
    }
    return result;
  } finally {
    await session.close();
  }
}

/** With `--against`, runs alternate between the two servers, so drift in the host's load favours neither. */
const ports = flags.against ? [port, flags.against] : [port];
const results = new Map(ports.map((p) => [p, []]));
for (let run = 1; run <= runs; run++) {
  for (const p of ports) results.get(p).push(await measure(p, run));
}
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)];
for (const [p, list] of results) {
  const pick = (key) => list.map((r) => r.configs[0].gpuMs[key]);
  const line = (key) => `${key} ${median(pick(key))} (${Math.min(...pick(key))} to ${Math.max(...pick(key))})`;
  console.log(`port ${p}, all drawn, median of ${list.length} runs: GPU ms ${line('p50')}, ${line('p95')}`);
  console.log(JSON.stringify({ port: p, runs: list.length, p50: pick('p50'), p95: pick('p95') }));
}
for (const failure of failures) console.error(`FAIL: ${failure}`);
process.exitCode = failures.length === 0 ? 0 : 1;
