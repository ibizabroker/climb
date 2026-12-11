import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { audioScenarios } from './lib/audio.mjs';
import { biome1Scenarios } from './lib/biome-1.mjs';
import { biome1AScenarios } from './lib/biome-1-a.mjs';
import { biome2Scenarios } from './lib/biome-2/index.mjs';
import { colourScenarios } from './lib/colour.mjs';
import { shrineScenarios } from './lib/c-shrine.mjs';
import { crumbleScenarios } from './lib/crumble.mjs';
import { dashScenarios } from './lib/dash.mjs';
import { powerCardScenarios } from './lib/power-card.mjs';
import { dRootsScenarios } from './lib/d-roots.mjs';
import { eCrownScenarios } from './lib/biome-1-e.mjs';
import { filmScenarios } from './lib/films.mjs';
import { gateScenarios } from './lib/gate.mjs';
import { glideScenarios } from './lib/glide.mjs';
import { DEVICE_NAMES, HIDDEN_TAB_EMULATION, openPage, parseArgs } from './lib/browser.mjs';
import { hudScenarios } from './lib/hud.mjs';
import { lanternScenarios } from './lib/lanterns.mjs';
import { hollowScenarios } from './lib/hollow.mjs';
import { joinScenarios } from './lib/join.mjs';
import { controlsScenarios } from './lib/controls.mjs';
import { menuScenarios } from './lib/menus.mjs';
import { menuSoundScenarios } from './lib/menu-sound.mjs';
import { movementScenarios } from './lib/movement.mjs';
import { musicScenarios } from './lib/music.mjs';
import { panelScenarios } from './lib/panel.mjs';
import { perfScenarios } from './lib/perf.mjs';
import { pieceScenarios } from './lib/pieces.mjs';
import { potionScenarios } from './lib/potions.mjs';
import { rockScenarios } from './lib/rock.mjs';
import { runScenarios } from './lib/run.mjs';
import { saveScenarios } from './lib/save.mjs';
import { shaderScenarios } from './lib/shaders.mjs';
import { sparkScenarios } from './lib/sparks.mjs';
import { tallScenarios } from './lib/tall.mjs';
import { thornScenarios } from './lib/thorns.mjs';
import { touchScenarios } from './lib/touch.mjs';
import { towerScenarios } from './lib/tower.mjs';
import { bodyScreenRectPx, OVERLAYS, pixelBox, showCollisionBox, umboScenarios } from './lib/umbo.mjs';
import { windScenarios } from './lib/wind.mjs';
import { worldScenarios } from './lib/worlds.mjs';

const HIDDEN_MS = 10_000;
const STEP_HZ = 120;
/** The terrain's flat fill (TERRAIN_COLOR in src/render/terrain.ts), the frame line, and white. The column has no fill of its own. */
const COLUMN_COLORS = [[0x05, 0x06, 0x0a], [0x8a, 0x8a, 0x94], [0xff, 0xff, 0xff]];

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
    await page.waitForTimeout(300);
    await page.screenshot({ path });
    const result = await page.evaluate(() => ({
      scale: window.visualViewport.scale,
      scrollY: window.scrollY,
    }));
    return { screenshot: path, ...result, pass: result.scale === 1 && result.scrollY === 0 };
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
    let pausedOnShow = true;
    if (mode === 'hidden') {
      method = 'emulated-visibility-and-held-raf';
      await page.evaluate(() => window.__emu.hide());
      await page.waitForTimeout(500);
      const hiddenStart = await readTick();
      await page.waitForTimeout(HIDDEN_MS - 500);
      ticksWhileHidden = (await readTick()) - hiddenStart;
      await page.evaluate(() => window.__emu.show());
      pausedOnShow = (await page.evaluate(() => window.__climb.getState())).app === 'paused';
      await page.keyboard.press('Escape');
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
      pausedOnShow,
      ticksWhileHidden,
      ticksAfter500ms,
      maxStepsFromResume,
      longestFrameMs,
      pass:
        ticksWhileHidden === 0 &&
        pausedOnShow &&
        maxStepsFromResume <= 8 &&
        Math.abs(ticksAfter500ms - expected) <= expected * 0.35 &&
        longestFrameMs >= HIDDEN_MS * 0.9,
    };
  },
};

const DRAWN_BOX_TOLERANCE_PX = 1.5;

scenarios['player-spawn'] = async (session, { outDir, device }) => {
  const { page } = session;
  await page.waitForTimeout(300);
  const m = await measureColumn(session, outDir, 'player-spawn');
  const { player, world, body, viewport, camera } = await page.evaluate(() => window.__climb.getState());
  const plain = await page.screenshot({ scale: 'css' });
  const [umbo, boxByDefault] = await Promise.all([
    pixelBox(page, plain, 'umboBody', OVERLAYS),
    pixelBox(page, plain, 'collisionBox'),
  ]);
  const expectedBox = bodyScreenRectPx(world.spawn, body, viewport, umbo.screen).at(camera.y);
  const umboAtSpawn =
    umbo.box !== null &&
    umbo.box.left >= expectedBox.left - 1 &&
    umbo.box.right <= expectedBox.right + 1 &&
    umbo.box.top >= expectedBox.top - 1 &&
    umbo.box.bottom <= expectedBox.bottom + 1;

  await showCollisionBox(page);
  const outlinePath = join(outDir, 'player-spawn-collision-box.png');
  const drawn = await pixelBox(page, await page.screenshot({ path: outlinePath }), 'collisionBox');
  const devicePixels = drawn.screen.width / umbo.screen.width;
  const drawnBox = drawn.box
    ? Object.fromEntries(Object.entries(drawn.box).map(([edge, px]) => [edge, px / devicePixels]))
    : null;
  const drawnBoxOffset = drawnBox
    ? Math.max(
        ...['left', 'right', 'top', 'bottom'].map((edge) => Math.abs(drawnBox[edge] - expectedBox[edge])),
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
    umboPixels: umbo.pixels,
    umboBox: umbo.box,
    boxPixelsByDefault: boxByDefault.pixels,
    collisionBoxScreenshot: outlinePath,
    drawnBox,
    expectedBox,
    drawnBoxOffset,
    measured: m,
    atSpawn,
    umboAtSpawn,
    drawnAtSpawn,
    columnOk,
    pass:
      atSpawn &&
      player.mode.kind === 'grounded' &&
      umboAtSpawn &&
      boxByDefault.pixels === 0 &&
      drawnAtSpawn &&
      columnOk,
  };
};
Object.assign(scenarios, audioScenarios, biome1Scenarios, biome1AScenarios, colourScenarios, controlsScenarios, crumbleScenarios, dashScenarios, dRootsScenarios, eCrownScenarios, gateScenarios, hollowScenarios, hudScenarios, lanternScenarios, menuScenarios, menuSoundScenarios, movementScenarios, musicScenarios, panelScenarios, perfScenarios, pieceScenarios, potionScenarios, powerCardScenarios, rockScenarios, runScenarios, saveScenarios, shaderScenarios, shrineScenarios, tallScenarios, thornScenarios, touchScenarios, towerScenarios, umboScenarios, worldScenarios);
Object.assign(scenarios, sparkScenarios);
Object.assign(scenarios, biome2Scenarios, windScenarios);
Object.assign(scenarios, glideScenarios);
Object.assign(scenarios, joinScenarios, filmScenarios);

const PHONES = ['iphone-13', 'pixel-7'];
const only = (devices, reason) => (device) => (devices.includes(device) ? null : `${reason}, so run it on ${devices.join(' or ')}`);
const CDP_TOUCH = only(['pixel-7'], 'it sends touches through CDP, which WebKit lacks');
/** Scenarios that cannot judge every device, each with why. drive.mjs exits 2 on any other device. */
const DEVICE_LIMITS = {
  resize: only(['desktop'], 'it resizes the window'),
  ultrawide: only(['desktop'], 'it resizes the window'),
  materials: only(['desktop'], 'it expects every layer on screen, and phones show only the column'),
  'no-zoom': only(['desktop', 'pixel-7'], 'it pinches through CDP, which WebKit lacks, and only a real iOS device can show pinch blocking'),
  'tap-timing': only(['desktop', 'pixel-7'], 'only Chromium can send a key event with a chosen time, through CDP'),
  'touch-desktop': only(['desktop'], 'it checks that desktop shows no touch controls'),
  'music-record': only(['desktop'], 'it records with MediaRecorder as webm, which WebKit cannot write'),
  'menu-pause-touch': only(PHONES, 'the pause button shows only on touch screens'),
  'menu-touch-settings': only(PHONES, 'desktop has no touch buttons to resize'),
  'menu-settings-reach': only(PHONES, 'it checks both phone orientations'),
  'dash-keys': only(['desktop'], 'phones have no keyboard'),
  'dash-button': only(PHONES, 'desktop shows no touch controls'),
  'dash-touch': CDP_TOUCH,
  'glide-touch': only(PHONES, 'desktop shows no touch controls'),
  ...Object.fromEntries(
    Object.keys(touchScenarios)
      .filter((touch) => touch !== 'touch-desktop')
      .map((touch) => [touch, only(PHONES, 'desktop shows no touch controls')]),
  ),
  ...Object.fromEntries(
    ['touch-short-jump', 'touch-full-jump', 'touch-wall-climb', 'touch-safe-area', 'touch-fuzz', 'touch-latency', 'touch-scale-fit'].map((touch) => [touch, CDP_TOUCH]),
  ),
};

const { positional, flags } = parseArgs(process.argv.slice(2), {
  valueFlags: ['port', 'device', 'out', 'mode', 'query'],
  boolFlags: ['video'],
});
const name = positional[0];

if (!name || name === 'list' || !scenarios[name]) {
  const list = Object.keys(scenarios).join(', ');
  const usage = `usage: node scripts/drive.mjs <scenario> [--port 5173] [--device ${DEVICE_NAMES.join('|')}] [--out dir] [--video] [--mode hidden|stall] [--query quality=low]\nscenarios: ${list}`;
  if (name && name !== 'list') console.error(`unknown scenario "${name}"`);
  console.error(usage);
  process.exit(name === 'list' ? 0 : 2);
}

const device = flags.device ?? 'desktop';
const port = flags.port ?? 5173;
const mode = flags.mode ?? 'hidden';
const outDir = flags.out ?? '/tmp/climb-drive';
mkdirSync(outDir, { recursive: true });

const refusal = DEVICE_LIMITS[name]?.(device);
if (refusal) {
  console.error(`${name} does not run on ${device}: ${refusal}`);
  process.exit(2);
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
  initScript: name === 'hide-resume' && mode === 'hidden' ? HIDDEN_TAB_EMULATION : scenarios[name].initScript,
  clock: scenarios[name].clock,
  title: Boolean(scenarios[name].title),
  query: flags.query,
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
