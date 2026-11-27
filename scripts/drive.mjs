import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DEVICE_NAMES, openPage, parseArgs } from './lib/browser.mjs';

const FILL_RGB = [0x1d, 0x1d, 0x22];
const BACKGROUND_RGB = [0x0b, 0x0b, 0x0f];

// Finds the grey column in a screenshot by scanning its middle row for pixels
// that differ from the clear colour. Runs in the page so no image library is needed.
async function measureColumn(session, outDir, name) {
  const { page } = session;
  const path = join(outDir, `${name}.png`);
  const png = await page.screenshot({ path, scale: 'css' });
  const measurement = await page.evaluate(
    async ({ b64, bg, fill }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${b64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const row = ctx.getImageData(0, Math.floor(image.height / 2), image.width, 1).data;
      const distance = (i, rgb) =>
        Math.abs(row[i] - rgb[0]) + Math.abs(row[i + 1] - rgb[1]) + Math.abs(row[i + 2] - rgb[2]);
      let left = -1;
      let right = -1;
      for (let x = 0; x < image.width; x++) {
        const i = x * 4;
        if (distance(i, fill) < 12 || distance(i, bg) > 40) {
          if (left < 0) left = x;
          right = x;
        }
      }
      return { screenWidth: image.width, screenHeight: image.height, left, right };
    },
    { b64: png.toString('base64'), bg: BACKGROUND_RGB, fill: FILL_RGB },
  );
  const columnWidth = measurement.right - measurement.left + 1;
  return {
    path,
    ...measurement,
    columnWidth,
    centeredOffset: measurement.left - (measurement.screenWidth - 1 - measurement.right),
    widthOverHeight: columnWidth / measurement.screenHeight,
    widthOverScreen: columnWidth / measurement.screenWidth,
  };
}

async function viewportOf(page) {
  return page.evaluate(() => window.__climb.getState().viewport);
}

const scenarios = {
  async boot(session, { outDir }) {
    const path = join(outDir, 'boot.png');
    await session.page.waitForTimeout(500);
    await session.page.screenshot({ path });
    const canvasVisible = await session.page.locator('canvas').isVisible();
    return {
      screenshot: path,
      canvasVisible,
      loopLogged: session.consoleLog.includes('climb: loop 120Hz'),
      pass: canvasVisible && session.consoleErrors.length === 0,
    };
  },

  async column(session, { outDir, device }) {
    await session.page.waitForTimeout(300);
    const m = await measureColumn(session, outDir, `${device}-column`);
    const viewport = await viewportOf(session.page);
    const centered = Math.abs(m.centeredOffset) <= 2;
    const aspectOk = Math.abs(m.widthOverHeight / (9 / 16) - 1) <= 0.01;
    const fullWidth = m.widthOverScreen >= 0.99;
    const capOk = viewport.visibleHeight <= 42 + 1e-9;
    const pass =
      device === 'desktop' ? centered && aspectOk : centered && fullWidth && capOk;
    return { screenshot: m.path, measured: m, viewport, centered, aspectOk, fullWidth, capOk, pass };
  },

  async resize(session, { outDir }) {
    await session.page.setViewportSize({ width: 800, height: 1200 });
    await session.page.waitForTimeout(400);
    const m = await measureColumn(session, outDir, 'resized');
    const aspectOk = Math.abs(m.widthOverHeight / (9 / 16) - 1) <= 0.01;
    return {
      screenshot: m.path,
      measured: m,
      aspectOk,
      centered: Math.abs(m.centeredOffset) <= 2,
      pass: aspectOk && Math.abs(m.centeredOffset) <= 2,
    };
  },

  async ultrawide(session, { outDir }) {
    await session.page.setViewportSize({ width: 2560, height: 1080 });
    await session.page.waitForTimeout(400);
    const m = await measureColumn(session, outDir, 'ultrawide');
    const aspectOk = Math.abs(m.widthOverHeight / (9 / 16) - 1) <= 0.01;
    const centered = Math.abs(m.centeredOffset) <= 2;
    return { screenshot: m.path, measured: m, aspectOk, centered, pass: aspectOk && centered };
  },

  async 'no-zoom'(session, { outDir }) {
    const { page } = session;
    const path = join(outDir, 'no-zoom.png');
    let method;
    if (session.cdp) {
      method = 'cdp-touch';
      const touch = (type, points) =>
        session.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
      const w = (await page.evaluate(() => innerWidth)) / 2;
      const h = (await page.evaluate(() => innerHeight)) / 2;
      await touch('touchStart', [
        { x: w - 40, y: h, id: 1 },
        { x: w + 40, y: h, id: 2 },
      ]);
      for (let i = 1; i <= 10; i++) {
        await touch('touchMove', [
          { x: w - 40 - i * 12, y: h, id: 1 },
          { x: w + 40 + i * 12, y: h, id: 2 },
        ]);
      }
      await touch('touchEnd', []);
      await touch('touchStart', [{ x: w, y: h + 200, id: 1 }]);
      for (let i = 1; i <= 10; i++) {
        await touch('touchMove', [{ x: w, y: h + 200 - i * 30, id: 1 }]);
      }
      await touch('touchEnd', []);
    } else {
      method = 'synthetic-gesture-events';
      await page.evaluate(() => {
        for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
          document.dispatchEvent(new Event(type, { cancelable: true }));
        }
      });
      await page.touchscreen.tap(200, 300);
      await page.evaluate(() => window.scrollTo(0, 400));
    }
    await page.waitForTimeout(300);
    await page.screenshot({ path });
    const result = await page.evaluate(() => ({
      scale: window.visualViewport.scale,
      scrollY: window.scrollY,
    }));
    return { screenshot: path, method, ...result, pass: result.scale === 1 && result.scrollY === 0 };
  },

  async 'tick-rate'(session, { outDir }) {
    const { page } = session;
    await page.waitForTimeout(1000);
    const { ticks, seconds } = await page.evaluate(async () => {
      const t0 = performance.now();
      const a = window.__climb.getState().tick;
      await new Promise((resolve) => setTimeout(resolve, 5000));
      const b = window.__climb.getState().tick;
      return { ticks: b - a, seconds: (performance.now() - t0) / 1000 };
    });
    const rate = ticks / seconds;
    const path = join(outDir, 'tick-rate.png');
    await page.screenshot({ path });
    return {
      screenshot: path,
      ticks,
      seconds,
      rate,
      pass: Math.abs(rate / 120 - 1) <= 0.02,
    };
  },

  async 'hide-resume'(session, { outDir }) {
    const { page } = session;
    await page.waitForTimeout(1000);
    const before = await page.evaluate(() => window.__climb.perf().maxStepsPerFrame);
    // A background tab stops requestAnimationFrame. A 10 s main-thread stall gives the
    // loop the same 10 s gap on the next frame, on every engine.
    await page.evaluate(() => {
      const end = performance.now() + 10_000;
      while (performance.now() < end);
    });
    await page.waitForTimeout(1500);
    const afterPerf = await page.evaluate(() => window.__climb.perf());
    const t1 = (await page.evaluate(() => window.__climb.getState())).tick;
    await page.waitForTimeout(500);
    const t2 = (await page.evaluate(() => window.__climb.getState())).tick;
    const path = join(outDir, 'resume.png');
    await page.screenshot({ path });
    return {
      screenshot: path,
      maxStepsPerFrameBefore: before,
      maxStepsPerFrame: afterPerf.maxStepsPerFrame,
      longestFrameMs: Math.max(...afterPerf.frameMs),
      tickAdvancedAfterResume: t2 > t1,
      pass:
        afterPerf.maxStepsPerFrame <= 8 && t2 > t1 && Math.max(...afterPerf.frameMs) >= 9000,
    };
  },
};

const { positional, flags } = parseArgs(process.argv.slice(2));
const name = positional[0];

if (!name || name === 'list' || !scenarios[name]) {
  const list = Object.keys(scenarios).join(', ');
  const usage = `usage: node scripts/drive.mjs <scenario> [--port 5173] [--device ${DEVICE_NAMES.join('|')}] [--out dir] [--video]\nscenarios: ${list}`;
  if (name && name !== 'list') console.error(`unknown scenario "${name}"`);
  console.error(usage);
  process.exit(name === 'list' ? 0 : 2);
}

const device = flags.device ?? 'desktop';
const port = flags.port ?? 5173;
const outDir = flags.out ?? '/tmp/climb-drive';
mkdirSync(outDir, { recursive: true });

if (name === 'ultrawide' || name === 'resize') {
  if (device !== 'desktop') {
    console.error(`${name} resizes the window, run it with --device desktop`);
    process.exit(2);
  }
}

const session = await openPage({ device, port, video: Boolean(flags.video), outDir });
try {
  const result = await scenarios[name](session, { outDir, device });
  const errors = session.consoleErrors;
  const pass = result.pass && errors.length === 0;
  console.log(JSON.stringify({ scenario: name, device, ...result, consoleErrors: errors, pass }));
  process.exitCode = pass ? 0 : 1;
} finally {
  await session.close();
}
