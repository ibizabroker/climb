import { chromium, devices, webkit } from '@playwright/test';

const PRESETS = {
  desktop: {
    engine: chromium,
    context: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  },
  'iphone-13': { engine: webkit, context: devices['iPhone 13'] },
  'pixel-7': { engine: chromium, context: devices['Pixel 7'] },
};

export const DEVICE_NAMES = Object.keys(PRESETS);

export function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      flags[key] = true;
    } else {
      flags[key] = next;
      i++;
    }
  }
  return { positional, flags };
}

// Mobile presets run at the full device screen, as a fullscreen page would, so
// the column maps to the whole screen width and height.
export async function openPage({ device, port, video, outDir, cpuThrottle }) {
  const preset = PRESETS[device];
  if (!preset) {
    throw new Error(`unknown device "${device}", expected one of ${DEVICE_NAMES.join(', ')}`);
  }
  const context = { ...preset.context };
  if (context.screen) context.viewport = { ...context.screen };
  if (video) context.recordVideo = { dir: outDir, size: context.viewport };

  const browser = await preset.engine.launch();
  const ctx = await browser.newContext(context);
  const page = await ctx.newPage();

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

  const url = `http://localhost:${port}/`;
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
