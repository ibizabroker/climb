import { chromium, devices, webkit } from '@playwright/test';

function fullscreen(device) {
  return { ...device, viewport: { ...device.screen } };
}

const PRESETS = {
  desktop: {
    engine: chromium,
    context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  },
  /** A 14-inch MacBook at its default scaled resolution: the screen the operator plays on. */
  laptop: {
    engine: chromium,
    context: { viewport: { width: 1512, height: 982 }, deviceScaleFactor: 2 },
  },
  ultrawide: {
    engine: chromium,
    context: { viewport: { width: 2560, height: 1080 }, deviceScaleFactor: 1 },
  },
  'iphone-13': { engine: webkit, context: fullscreen(devices['iPhone 13']) },
  'pixel-7': { engine: chromium, context: fullscreen(devices['Pixel 7']) },
};

export function HIDDEN_TAB_EMULATION() {
  let hidden = false;
  let held = [];
  const raf = window.requestAnimationFrame.bind(window);
  Object.defineProperty(Document.prototype, 'visibilityState', {
    get: () => (hidden ? 'hidden' : 'visible'),
    configurable: true,
  });
  Object.defineProperty(Document.prototype, 'hidden', { get: () => hidden, configurable: true });
  window.requestAnimationFrame = (callback) => {
    if (hidden) {
      held.push(callback);
      return 0;
    }
    return raf(callback);
  };
  window.__emu = {
    hide() {
      hidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    show() {
      hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      const pending = held;
      held = [];
      pending.forEach((callback) => raf(callback));
    },
  };
}

/**
 * The game opens on its title screen. A scenario not about the menus starts in play, through `?play`, on every navigation and reload.
 * It also gets `?nocard`, so the ability card does not stop a scenario that scripts a climb past a shrine. `?card` keeps the card.
 * `?nofilm` leaves the films out, so a gate does not wait on one. `?film` keeps them.
 */
export function START_IN_PLAY() {
  const url = new URL(location.href);
  if (url.protocol !== 'http:' || url.pathname !== '/') return;
  const had = url.searchParams.toString();
  if (!url.searchParams.has('play')) url.searchParams.set('play', '');
  if (!url.searchParams.has('card') && !url.searchParams.has('nocard')) url.searchParams.set('nocard', '');
  if (!url.searchParams.has('film') && !url.searchParams.has('nofilm')) url.searchParams.set('nofilm', '');
  if (url.searchParams.toString() !== had) history.replaceState(history.state, '', url);
}

/** A software-GL host shared with other runs can take minutes to load the page; a slow load is not a failure. */
/**
 * Headless Chromium falls back to SwiftShader software GL unless told to use the GPU, and SwiftShader takes seconds
 * per frame here, which turns every real-time scenario into a load test. On macOS these flags give ANGLE on Metal,
 * the path a Mac user's Chrome takes. Elsewhere Chromium ignores them and keeps its default.
 */
export const CHROMIUM_GPU_ARGS = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [];

export const NAVIGATION_TIMEOUT_MS = 180_000;

export const DEVICE_NAMES = Object.keys(PRESETS);

function usageError(message) {
  console.error(message);
  process.exit(2);
}

export function parseArgs(argv, { valueFlags = [], boolFlags = [] } = {}) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (valueFlags.includes(key)) {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) usageError(`--${key} needs a value`);
      flags[key] = next;
      i++;
    } else if (boolFlags.includes(key)) {
      flags[key] = true;
    } else {
      const known = [...valueFlags, ...boolFlags].map((flag) => `--${flag}`).join(', ');
      const glued = /[\s=]/.test(key) ? ' (a flag and its value must be separate arguments)' : '';
      usageError(`unknown flag "${arg}"${glued}, expected one of ${known}`);
    }
  }
  return { positional, flags };
}

/**
 * A page query for a dev lane: lanes that name no world run on the test tower, the movement baseline they were
 * written against, while a player who names none starts in Biome 1. They also leave out the ability card, which would
 * hold a climb scripted past a shrine; `card` in the query keeps it.
 */
export function devQuery(query = '') {
  const params = new URLSearchParams(query);
  if (!params.has('world')) params.set('world', 'test-tower');
  if (!params.has('card')) params.set('nocard', '');
  if (!params.has('film')) params.set('nofilm', '');
  return `?${params}`.replace(/=(&|$)/g, '$1');
}

/** How far past an installed clock's start a paused clock stops. */
const PAUSE_AFTER_MS = 1000;

export async function openPage({ device, port, video, outDir, cpuThrottle, initScript, html, clock, query, title = false }) {
  const preset = PRESETS[device];
  if (!preset) {
    throw new Error(`unknown device "${device}", expected one of ${DEVICE_NAMES.join(', ')}`);
  }
  const context = { ...preset.context };
  if (video) context.recordVideo = { dir: outDir, size: context.viewport };

  const browser = await preset.engine.launch(preset.engine === chromium ? { args: CHROMIUM_GPU_ARGS } : {});
  const ctx = await browser.newContext(context);
  ctx.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
  if (!title) await ctx.addInitScript(START_IN_PLAY);
  if (initScript) await ctx.addInitScript(initScript);
  const page = await ctx.newPage();
  if (clock) await page.clock.install(clock.time === undefined ? undefined : { time: clock.time });
  // A clock paused before the page loads runs no frame the harness did not ask for, so every run draws the same pixels.
  // It pauses a second past its start: install's clock has already ticked, and pausing at the start itself throws
  // "Cannot fast-forward to the past" whenever a millisecond passed between the two calls.
  if (clock?.paused) await page.clock.pauseAt(clock.time + PAUSE_AFTER_MS);

  const consoleErrors = [];
  const consoleLog = [];
  page.on('console', (message) => {
    consoleLog.push(message.text());
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(String(error)));

  let cdp = null;
  if (preset.engine === chromium) {
    cdp = await ctx.newCDPSession(page);
    if (cpuThrottle && cpuThrottle > 1) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuThrottle });
    }
  } else if (cpuThrottle && cpuThrottle > 1) {
    throw new Error('--cpu-throttle needs a Chromium device');
  }

  let url = `http://localhost:${port}/`;
  if (html) {
    url += '__control';
    await ctx.route(url, (route) => route.fulfill({ contentType: 'text/html', body: html }));
  } else {
    url += devQuery(query);
  }
  await page.goto(url);
  await page.waitForFunction(() => window.__climb !== undefined);

  return {
    page,
    cdp,
    browser,
    consoleErrors,
    consoleLog,
    isChromium: preset.engine === chromium,
    async close() {
      await ctx.close();
      await browser.close();
    },
  };
}
