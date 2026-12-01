import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openPage, parseArgs } from './lib/browser.mjs';

/**
 * Screenshots a committed replay at fixed seconds into it, so two builds of the game draw the same frames and
 * `node scripts/compare-shots.mjs` can diff them pixel by pixel.
 */
const FRAME_MS = 1000 / 60;
const WARM_FRAMES = 60;

/**
 * Makes the page a function of its frame count: `performance.now()` reads frames times 1/60 s however long the host
 * took, Math.random is seeded, and animation frames hold once the count reaches the target `__shots.runTo` sets.
 * Textures load on real time, so it also records every image the page asks for, and `__shots.imagesReady` waits for
 * each to decode.
 */
function FRAME_CLOCK({ frameMs, warm }) {
  const images = [];
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    ...src,
    set(value) {
      images.push(this);
      src.set.call(this, value);
    },
  });
  let frame = 0;
  let target = warm;
  let lastTime = null;
  let reached = null;
  let held = [];
  const raf = window.requestAnimationFrame.bind(window);
  performance.now = () => frame * frameMs;
  let seed = 0x9e3779b9;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const run = (callback) =>
    raf((time) => {
      if (time !== lastTime) {
        lastTime = time;
        frame++;
      }
      callback(frame * frameMs);
      if (frame >= target && reached) {
        const done = reached;
        reached = null;
        setTimeout(done, 100);
      }
    });
  window.requestAnimationFrame = (callback) => {
    if (frame >= target) held.push(callback);
    else run(callback);
    return 0;
  };
  window.__shots = {
    frame: () => frame,
    /** Resolves to the image count once every image has loaded and decoded; three.js's load handler has run by then. */
    async imagesReady() {
      await Promise.all(images.map((image) => image.decode()));
      if (images.length === 0 || images.some((image) => !image.complete || image.naturalWidth === 0)) throw new Error(`images not ready: ${images.length} requested`);
      return images.length;
    },
    runTo(next) {
      target = next;
      return new Promise((resolve) => {
        reached = resolve;
        const pending = held;
        held = [];
        pending.forEach(run);
      });
    },
  };
}

const { flags } = parseArgs(process.argv.slice(2), { valueFlags: ['port', 'device', 'climb', 'at', 'out'] });
const port = flags.port ?? 5173;
const device = flags.device ?? 'laptop';
const name = flags.climb ?? 'biome-1-clear';
const at = (flags.at ?? '5,30,60,90,120').split(',').map(Number);
if (!flags.out) {
  console.error('--out <dir> is required');
  process.exit(2);
}
if (at.some((seconds, i) => !(seconds >= 0) || (i > 0 && seconds <= (at[i - 1] ?? 0)))) {
  console.error(`--at needs ascending seconds, since the frame clock only runs forward: ${flags.at}`);
  process.exit(2);
}
mkdirSync(flags.out, { recursive: true });
const text = readFileSync(new URL(`./replays/${name}.json`, import.meta.url), 'utf8');
const query = new URLSearchParams({ world: JSON.parse(text).world });

const initScript = { content: `(${FRAME_CLOCK})(${JSON.stringify({ frameMs: FRAME_MS, warm: WARM_FRAMES })})` };
const session = await openPage({ device, port, query: query.toString(), initScript });
try {
  await session.page.waitForFunction((warm) => window.__shots.frame() >= warm, WARM_FRAMES);
  const images = await session.page.evaluate(() => window.__shots.imagesReady());
  await session.page.evaluate((json) => window.__climb.loadReplay(json), text);
  for (const seconds of at) {
    await session.page.evaluate((frame) => window.__shots.runTo(frame), WARM_FRAMES + Math.round((seconds * 1000) / FRAME_MS));
    const { meter, tick } = await session.page.evaluate(() => window.__climb.getState());
    const path = join(flags.out, `${device}-${name}-${String(seconds).padStart(3, '0')}s.png`);
    writeFileSync(path, await session.page.screenshot());
    console.log(JSON.stringify({ seconds, tick, height: meter.height, images, path }));
  }
  if (session.consoleErrors.length > 0) throw new Error(session.consoleErrors.join(' | '));
} finally {
  await session.close();
}
