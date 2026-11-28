import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DEVICE_NAMES, HIDDEN_TAB_EMULATION, openPage, parseArgs } from './lib/browser.mjs';
import { movementScenarios } from './lib/movement.mjs';
import { panelScenarios } from './lib/panel.mjs';
import { touchScenarios } from './lib/touch.mjs';
import { towerScenarios } from './lib/tower.mjs';

const HIDDEN_MS = 10_000;
const STEP_HZ = 120;
const FILL_RGB = [0x1d, 0x1d, 0x22];
const COLUMN_COLORS = [FILL_RGB, [0x5a, 0x5a, 0x66], [0x8a, 0x8a, 0x94], [0xff, 0xff, 0xff]];

async function measureColumn(session, outDir, name) {
  const { page } = session;
  const path = join(outDir, `${name}.png`);
  const png = await page.screenshot({ path, scale: 'css' });
  const measurement = await page.evaluate(
    async ({ b64, colors }) => {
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
        if (colors.some((rgb) => distance(i, rgb) < 12)) {
          if (left < 0) left = x;
          right = x;
        }
      }
      return { screenWidth: image.width, screenHeight: image.height, left, right };
    },
    { b64: png.toString('base64'), colors: COLUMN_COLORS },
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
    if (!session.cdp) {
      return {
        screenshot: path,
        method,
        ...result,
        result: 'inconclusive',
        reason: 'WebKit has no CDP touch and synthetic gesture events never zoom the page, so only a real iOS device can show pinch blocking',
        pass: false,
      };
    }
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

  async 'hide-resume'(session, { outDir, mode }) {
    const { page } = session;
    await page.waitForTimeout(1500);
    const readTick = async () => (await page.evaluate(() => window.__climb.getState())).tick;
    let ticksWhileHidden = 0;
    let method;
    if (mode === 'hidden') {
      method = 'emulated-visibility-and-held-raf';
      await page.evaluate(() => window.__emu.hide());
      await page.waitForTimeout(500);
      const hiddenStart = await readTick();
      await page.waitForTimeout(HIDDEN_MS - 500);
      ticksWhileHidden = (await readTick()) - hiddenStart;
      await page.evaluate(() => window.__emu.show());
    } else {
      method = 'main-thread-stall';
      await page.evaluate((ms) => {
        const end = performance.now() + ms;
        while (performance.now() < end);
      }, HIDDEN_MS);
    }
    const resumeTick = await readTick();
    await page.waitForTimeout(500);
    const ticksAfter500ms = (await readTick()) - resumeTick;
    await page.waitForTimeout(1000);
    const perf = await page.evaluate(() => window.__climb.perf());
    const longestFrameMs = Math.max(...perf.frameMs);
    const resumeIndex = perf.frameMs.indexOf(longestFrameMs);
    const maxStepsFromResume = Math.max(...perf.stepsPerFrame.slice(resumeIndex));
    const path = join(outDir, 'resume.png');
    await page.screenshot({ path });
    const expected = 0.5 * STEP_HZ;
    return {
      screenshot: path,
      method,
      ticksWhileHidden,
      ticksAfter500ms,
      maxStepsFromResume,
      longestFrameMs,
      pass:
        ticksWhileHidden === 0 &&
        maxStepsFromResume <= 8 &&
        Math.abs(ticksAfter500ms - expected) <= expected * 0.35 &&
        longestFrameMs >= HIDDEN_MS * 0.9,
    };
  },
};

const COLUMN_WIDTH = 18;
const DRAWN_BOX_TOLERANCE_PX = 1.5;

function bodyScreenRectPx(pos, body, viewport, screen) {
  const contentHeight = screen.height - viewport.letterbox.top - viewport.letterbox.bottom;
  const pixelsPerTile = contentHeight / viewport.visibleHeight;
  const leftEdge = COLUMN_WIDTH / 2 - viewport.visibleWidth / 2;
  const toX = (x) => (x - leftEdge) * pixelsPerTile;
  const toY = (y) => viewport.letterbox.top + (viewport.visibleHeight - y) * pixelsPerTile;
  return {
    left: toX(pos.x - body.halfWidth),
    right: toX(pos.x + body.halfWidth),
    top: toY(pos.y + body.height),
    bottom: toY(pos.y),
  };
}

function whiteBox(page, png) {
  return page.evaluate(async (b64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${b64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, image.width, image.height);
    const box = { left: image.width, right: 0, top: image.height, bottom: 0 };
    let pixels = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] <= 240 || data[i + 1] <= 240 || data[i + 2] <= 240) continue;
      const x = (i / 4) % image.width;
      const y = Math.floor(i / 4 / image.width);
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x + 1);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y + 1);
      pixels++;
    }
    return { pixels, box: pixels > 0 ? box : null, screen: { width: image.width, height: image.height } };
  }, png.toString('base64'));
}

scenarios['player-spawn'] = async (session, { outDir, device }) => {
  await session.page.waitForTimeout(300);
  const m = await measureColumn(session, outDir, 'player-spawn');
  const { player, world, body, viewport } = await session.page.evaluate(() =>
    window.__climb.getState(),
  );
  const drawn = await whiteBox(session.page, await session.page.screenshot({ scale: 'css' }));
  const expectedBox = bodyScreenRectPx(world.spawn, body, viewport, drawn.screen);
  const drawnBoxOffset = drawn.box
    ? Math.max(
        ...['left', 'right', 'top', 'bottom'].map((edge) =>
          Math.abs(drawn.box[edge] - expectedBox[edge]),
        ),
      )
    : null;
  const atSpawn = player.pos.x === world.spawn.x && player.pos.y === world.spawn.y;
  const drawnAtSpawn = drawnBoxOffset !== null && drawnBoxOffset <= DRAWN_BOX_TOLERANCE_PX;
  const aspectOk = Math.abs(m.widthOverHeight / (9 / 16) - 1) <= 0.01;
  const columnOk =
    device === 'desktop'
      ? Math.abs(m.centeredOffset) <= 2 && aspectOk
      : m.widthOverScreen >= 0.99;
  return {
    screenshot: m.path,
    player,
    whitePixels: drawn.pixels,
    drawnBox: drawn.box,
    expectedBox,
    drawnBoxOffset,
    measured: m,
    atSpawn,
    drawnAtSpawn,
    columnOk,
    pass: atSpawn && player.mode.kind === 'grounded' && drawnAtSpawn && columnOk,
  };
};
Object.assign(scenarios, movementScenarios, panelScenarios, towerScenarios, touchScenarios);

const { positional, flags } = parseArgs(process.argv.slice(2), {
  valueFlags: ['port', 'device', 'out', 'mode'],
  boolFlags: ['video'],
});
const name = positional[0];

if (!name || name === 'list' || !scenarios[name]) {
  const list = Object.keys(scenarios).join(', ');
  const usage = `usage: node scripts/drive.mjs <scenario> [--port 5173] [--device ${DEVICE_NAMES.join('|')}] [--out dir] [--video] [--mode hidden|stall]\nscenarios: ${list}`;
  if (name && name !== 'list') console.error(`unknown scenario "${name}"`);
  console.error(usage);
  process.exit(name === 'list' ? 0 : 2);
}

const device = flags.device ?? 'desktop';
const port = flags.port ?? 5173;
const mode = flags.mode ?? 'hidden';
const outDir = flags.out ?? '/tmp/climb-drive';
mkdirSync(outDir, { recursive: true });

if (name === 'ultrawide' || name === 'resize') {
  if (device !== 'desktop') {
    console.error(`${name} resizes the window, run it with --device desktop`);
    process.exit(2);
  }
}

if (mode !== 'hidden' && mode !== 'stall') {
  console.error(`--mode must be hidden or stall, got "${mode}"`);
  process.exit(2);
}

const session = await openPage({
  device,
  port,
  video: Boolean(flags.video),
  outDir,
  initScript: name === 'hide-resume' && mode === 'hidden' ? HIDDEN_TAB_EMULATION : undefined,
});
try {
  const result = await scenarios[name](session, { outDir, device, mode, port });
  const errors = session.consoleErrors;
  const pass = result.pass && errors.length === 0;
  const inconclusive = Boolean(result.inconclusive);
  const status = inconclusive ? 'inconclusive' : pass ? 'pass' : 'fail';
  console.log(JSON.stringify({ scenario: name, device, ...result, consoleErrors: errors, status, pass }));
  process.exitCode = inconclusive ? 3 : pass ? 0 : 1;
} finally {
  await session.close();
}
