import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  getState,
  isInsideSolid,
  mulberry32,
  scriptInput,
  shoot,
  startTracking,
  stopTracking,
  waitFor,
  waitForTick,
} from './movement.mjs';
import { devQuery, NAVIGATION_TIMEOUT_MS, START_IN_PLAY } from './browser.mjs';
import { LONGEST_FADE_STEPS, stopWatching, watchRun } from './run.mjs';
import { bodyScreenRectPx } from './umbo.mjs';

const STEP_HZ = 120;

const waitForMode = (page, kind) =>
  waitFor(page, (wanted) => window.__climb.getState().player.mode.kind === wanted, kind);

const REPLAY_DIR = new URL('../replays/', import.meta.url).pathname;
const replayText = (name) => readFileSync(join(REPLAY_DIR, `${name}.json`), 'utf8');

/**
 * Plays a replay and samples every frame until it ends. The last sample is the first frame after the end, read in the
 * page: the sim keeps running in real time, so a state read one round trip later can be a different moment.
 */
async function playReplayToEnd(page, text) {
  return page.evaluate(
    (json) =>
      new Promise((resolve) => {
        window.__climb.loadReplay(json);
        const out = [];
        const sample = () => {
          const s = window.__climb.getState();
          out.push({
            tick: s.tick,
            y: s.player.pos.y,
            cameraY: s.camera.y,
            visibleHeight: s.viewport.visibleHeight,
            kind: s.player.mode.kind,
          });
          if (s.replay.mode === 'playing') requestAnimationFrame(sample);
          else resolve(out);
        };
        requestAnimationFrame(sample);
      }),
    text,
  );
}

function viewMargin(samples, bodyHeight) {
  return Math.min(
    ...samples.map((s) =>
      Math.min(s.y - (s.cameraY - s.visibleHeight / 2), s.cameraY + s.visibleHeight / 2 - (s.y + bodyHeight)),
    ),
  );
}

async function plotTrace(page, samples, path) {
  const view = await page.context().newPage();
  const data = samples.map((s) => [s.tick, s.y, s.cameraY, s.visibleHeight]);
  await view.setViewportSize({ width: 900, height: 600 });
  await view.setContent('<body style="margin:0;background:#0b0b0f"><canvas id="c" width="900" height="600"></canvas></body>');
  await view.evaluate((rows) => {
    const ctx = document.getElementById('c').getContext('2d');
    const t0 = rows[0][0];
    const t1 = rows[rows.length - 1][0];
    const x = (t) => 40 + ((t - t0) / (t1 - t0)) * 840;
    const y = (v) => 580 - (v / 260) * 560;
    ctx.fillStyle = 'rgba(120,160,255,0.25)';
    ctx.beginPath();
    rows.forEach(([t, , c, h], i) => (i ? ctx.lineTo(x(t), y(c + h / 2)) : ctx.moveTo(x(t), y(c + h / 2))));
    for (let i = rows.length - 1; i >= 0; i--) ctx.lineTo(x(rows[i][0]), y(rows[i][2] - rows[i][3] / 2));
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    rows.forEach(([t, py], i) => (i ? ctx.lineTo(x(t), y(py)) : ctx.moveTo(x(t), y(py))));
    ctx.stroke();
    ctx.fillStyle = '#ccc';
    ctx.font = '14px monospace';
    ctx.fillText('player height (white) inside the camera view (blue band), by tick', 40, 18);
  }, data);
  await view.screenshot({ path });
  await view.close();
}

async function towerReplay({ page }, { outDir, device }) {
  const started = Date.now();
  const samples = await playReplayToEnd(page, replayText('test-tower-clear'));
  const wallSeconds = (Date.now() - started) / 1000;
  const state = await getState(page);
  const screenshot = await shoot(page, outDir, device === 'iphone-13' ? 'tower-iphone' : 'tower-top');
  const plot = join(outDir, `camera-trace-${device}.png`);
  await plotTrace(page, samples, plot);
  const margin = viewMargin(samples, state.body.height);
  const top = state.world.height;
  return {
    screenshot,
    plot,
    wallSeconds,
    samples: samples.length,
    final: state.player.pos,
    mode: state.player.mode.kind,
    meter: state.meter,
    towerHeight: top,
    smallestViewMargin: margin,
    pass:
      state.player.mode.kind === 'grounded' &&
      state.player.pos.y === top &&
      state.meter.best === state.meter.top &&
      margin > 0,
  };
}

async function cornerBand({ page }, { outDir }) {
  const samples = await playReplayToEnd(page, replayText('test-tower-corner'));
  const state = await getState(page);
  const screenshot = await shoot(page, outDir, 'corner-band');
  return {
    screenshot,
    final: state.player.pos,
    seconds: samples.length ? (samples.at(-1).tick - samples[0].tick) / 120 : 0,
    pass: state.player.mode.kind === 'grounded' && state.player.pos.y === state.world.height,
  };
}

const DYING_STEPS = 0.4 * STEP_HZ;
const FADE_SHOT_STEPS = 10;
const ARRIVING_STEPS = 0.2 * STEP_HZ;

/** What `fadeOpacity` in `src/game/respawn.ts` draws for a phase. */
function curtainFor(phase) {
  if (phase.kind === 'dying') return Math.min(1, (phase.steps + 1) / DYING_STEPS);
  return phase.kind === 'arriving' ? 1 - phase.steps / ARRIVING_STEPS : 0;
}

/** The curtain is black for two steps: the last of the fade out and the one that respawns. */
const isBlackStep = ({ kind, steps }) => (kind === 'dying' && steps === DYING_STEPS - 1) || (kind === 'arriving' && steps === 0);

/**
 * Plays a replay that ends in a fall and samples every frame, in the page, from the load until the fade after the death
 * clears. `curtain` is the opacity of the drawn fade element. `window.__climbFadeShown` turns true once the fade out is
 * FADE_SHOT_STEPS old, for a screenshot.
 */
function playUntilFadeClears(page, text) {
  return page.evaluate(
    ({ json, shotSteps }) =>
      new Promise((resolve) => {
        window.__climb.loadReplay(json);
        const out = [];
        const sample = () => {
          const { tick, run, player, replay } = window.__climb.getState();
          const curtain = Number(document.querySelector('#fade').style.opacity);
          out.push({ tick, phase: run.phase, curtain, kind: player.mode.kind, pos: player.pos, replay: replay.mode });
          if (run.phase.kind === 'dying' && run.phase.steps >= shotSteps) window.__climbFadeShown = true;
          const arrived = out.some((s) => s.phase.kind === 'arriving');
          if (arrived && run.phase.kind === 'playing') resolve(out);
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }),
    { json: text, shotSteps: FADE_SHOT_STEPS },
  );
}

function fadeSteps(samples) {
  const dying = samples.find((s) => s.phase.kind === 'dying');
  const arriving = samples.find((s) => s.phase.kind === 'arriving');
  if (!dying || !arriving) return null;
  const stepOf = (sample) => sample.tick - 1;
  const deathStep = stepOf(dying) - dying.phase.steps;
  const blackStep = stepOf(arriving) - arriving.phase.steps;
  const phases = samples.map((s) => s.phase.kind).filter((kind, i, kinds) => kind !== kinds[i - 1]);
  return {
    deathStep,
    blackStep,
    outSteps: blackStep - deathStep,
    respawnedAt: arriving.pos,
    phases,
    curtainPeak: Math.max(...samples.map((s) => s.curtain)),
    curtainAfter: samples.at(-1).curtain,
    curtainOff: samples.filter((s) => Math.abs(s.curtain - curtainFor(s.phase)) > 1e-5).length,
    blackFrames: samples.filter((s) => isBlackStep(s.phase)).length,
  };
}

async function fallDeath({ page }, { outDir }) {
  const text = replayText('test-tower-shaft-edge');
  const watching = playUntilFadeClears(page, text);
  const replayMs = (JSON.parse(text).frames.length / STEP_HZ) * 1000;
  await page.waitForFunction(() => window.__climbFadeShown === true, undefined, { polling: 'raf', timeout: replayMs + 60_000 });
  const fading = await shoot(page, outDir, 'fall-death');
  const samples = await watching;
  const before = samples.find((s) => s.replay !== 'playing');
  const dead = samples.find((s) => s.kind === 'dead');
  const after = await getState(page);
  await shoot(page, outDir, 'respawned');
  const fade = fadeSteps(samples);
  const { spawn } = after.world;
  const atSpawn = after.player.pos.x === spawn.x && after.player.pos.y === spawn.y;
  return {
    screenshot: fading,
    deathHeight: dead?.pos.y,
    startedFrom: before?.pos,
    respawn: after.player.pos,
    bestAfter: after.meter.best,
    fade,
    samples: samples.length,
    // A loaded host can draw no frame on either black step, and then no sample can show the curtain at 1.
    inconclusive: fade !== null && fade.blackFrames === 0,
    pass:
      dead !== undefined &&
      fade !== null &&
      fade.outSteps === DYING_STEPS &&
      fade.phases.join() === 'playing,dying,arriving,playing' &&
      fade.curtainOff === 0 &&
      fade.blackFrames > 0 &&
      fade.curtainPeak === 1 &&
      fade.curtainAfter === 0 &&
      fade.respawnedAt.x === spawn.x &&
      fade.respawnedAt.y === spawn.y &&
      atSpawn &&
      after.meter.best >= 100 &&
      after.meter.height === 0,
  };
}

async function shortDrop({ page }, { outDir }) {
  const before = (await playReplayToEnd(page, replayText('test-tower-stairs-edge'))).at(-1);
  await waitForMode(page, 'grounded');
  const landed = await getState(page);
  await waitForTick(page, landed.tick + 1.2 * STEP_HZ);
  const after = await getState(page);
  const screenshot = await shoot(page, outDir, 'short-drop');
  const dropped = before.y - after.player.pos.y;
  const margin = Math.min(
    after.player.pos.y - (after.camera.y - after.viewport.visibleHeight / 2),
    after.camera.y + after.viewport.visibleHeight / 2 - (after.player.pos.y + after.body.height),
  );
  return {
    screenshot,
    dropped,
    cameraBefore: before.cameraY,
    cameraAfter: after.camera.y,
    mode: after.player.mode.kind,
    pass:
      after.player.mode.kind === 'grounded' &&
      dropped > 5 &&
      dropped < after.world.fallLimit &&
      after.camera.y < before.cameraY &&
      margin > 0,
  };
}

const FUZZ_SEED = 42;
const FUZZ_STEPS = 60 * STEP_HZ;
const FUZZ_BUTTONS = ['left', 'right', 'jump'];

export function fuzzScript(seed, steps) {
  const random = mulberry32(seed);
  const held = new Set();
  const events = [];
  for (let step = 0; step < steps; step += 1 + Math.floor(random() * 12)) {
    const button = FUZZ_BUTTONS[Math.floor(random() * FUZZ_BUTTONS.length)];
    const down = !held.has(button);
    if (down) held.add(button);
    else held.delete(button);
    events.push({ step, button, down });
  }
  for (const button of held) events.push({ step: steps, button, down: false });
  return events;
}

async function towerFuzz({ page }, { outDir }) {
  const { body, world } = await getState(page);
  const events = fuzzScript(FUZZ_SEED, FUZZ_STEPS);
  await startTracking(page);
  await watchRun(page);
  const base = await scriptInput(page, events);
  await page.waitForFunction((end) => window.__climb.getState().tick > end, base + FUZZ_STEPS, {
    polling: 'raf',
    timeout: 2 * FUZZ_STEPS * (1000 / STEP_HZ),
  });
  const samples = await stopTracking(page);
  const { longestFade, events: deaths } = await stopWatching(page);
  const inside = samples.filter((s) => isInsideSolid(s.pos, body, world.solids));
  const modes = [...new Set(samples.map((s) => s.mode.kind))];
  const { meter } = await getState(page);
  const screenshot = await shoot(page, outDir, 'tower-fuzz');
  return {
    screenshot,
    seed: FUZZ_SEED,
    events: events.length,
    steps: FUZZ_STEPS,
    frames: samples.length,
    modesSeen: modes,
    framesInsideSolid: inside.length,
    firstInside: inside[0] ?? null,
    best: meter.best,
    deaths: deaths.filter((event) => event.kind === 'died').length,
    longestFade,
    pass: inside.length === 0 && samples.length > 0 && modes.length >= 2 && longestFade <= LONGEST_FADE_STEPS,
  };
}

const COLUMN_WIDTH = 18;

async function meter({ page }, { outDir }) {
  await page.waitForTimeout(300);
  const { viewport } = await getState(page);
  const screen = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const { text, unclipped, ...rect } = await page.evaluate(() => {
    const el = document.getElementById('meter');
    const { left, right, top, bottom } = el.getBoundingClientRect();
    return { left, right, top, bottom, text: el.textContent, unclipped: el.scrollWidth <= el.clientWidth };
  });
  const tilePx = screen.width / viewport.visibleWidth;
  const play = {
    left: (screen.width - (COLUMN_WIDTH - 2) * tilePx) / 2,
    right: (screen.width + (COLUMN_WIDTH - 2) * tilePx) / 2,
  };
  const screenshot = await shoot(page, outDir, 'meter');
  const offPlay = rect.left >= play.right - 0.5 || rect.right <= play.left + 0.5;
  // A phone's column fills the screen, so the meter sits on the play area's top-right corner, against the right wall.
  const onWall = rect.right > play.right && rect.right <= play.right + tilePx + 0.5;
  const onScreen = rect.left >= 0 && rect.right <= screen.width + 0.5 && rect.top >= 0 && rect.bottom <= screen.height;
  const full = /^\d+ m\nbest \d+$/.test(text) && unclipped;
  return { screenshot, screen, meter: rect, text, play, tilePx, offPlay, onWall, onScreen, full, pass: (offPlay || onWall) && onScreen && full };
}

const FRAME_RGB = [0x8a, 0x8a, 0x94];
/** TERRAIN_COLOR in src/render/terrain.ts. The column has no fill of its own: the scenery shows through it. */
const SOLID_RGB = [0x05, 0x06, 0x0a];
const PLAYER_RGB = [0xff, 0xff, 0xff];
const UMBO_SPEC = new URL('../../src/art/umbo/spec.ts', import.meta.url);

/** Every palette colour of Umbo except the ink, which is too close to the dark scenery to tell apart. Read from the rig spec when the branch has it. */
function umboColours() {
  if (!existsSync(UMBO_SPEC)) return [];
  const palettes = readFileSync(UMBO_SPEC, 'utf8').split('palettes:')[1].split('motion:')[0];
  const hex = [...new Set(palettes.replace(/"ink":"#[0-9a-f]{6}"/gi, '').match(/#[0-9a-f]{6}/gi))];
  return hex.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
}

/** How far past Umbo's body, in tiles, its bloom and wake can reach, where a clip that failed would show its colours. */
const UMBO_REACH_TILES = 2;

/** Umbo's body grown by its reach, in CSS pixels. */
function umboReach({ player, body, viewport, camera }, screen) {
  const rect = bodyScreenRectPx(player.pos, body, viewport, screen);
  const box = rect.at(camera.y);
  const reach = UMBO_REACH_TILES * rect.pixelsPerTile;
  return { left: box.left - reach, right: box.right + reach, top: box.top - reach, bottom: box.bottom + reach };
}

/**
 * The page's own UI, which sits outside the column on a wide screen. The meter's dimmed best row blends to within the
 * match of the frame grey over the dark scenery, so the clip is judged on the canvas alone.
 */
const HIDE_UI = '#menu, .menu-pause, #meter, .card { visibility: hidden !important; }';

async function frameRows(page, state) {
  const { viewport, pixelRatio: ratio } = state;
  const reach = umboReach(state, page.viewportSize());
  const png = await page.screenshot({ scale: 'device', style: HIDE_UI });
  return page.evaluate(
    async ({ b64, colors, viewport, ratio, reach }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${b64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const { data } = ctx.getImageData(0, 0, image.width, image.height);
      const near = (i, rgb, tolerance = 16) =>
        Math.abs(data[i] - rgb[0]) + Math.abs(data[i + 1] - rgb[1]) + Math.abs(data[i + 2] - rgb[2]) < tolerance;

      const dpr = image.width / innerWidth;
      const cssWidth = innerWidth;
      const cssHeight = innerHeight;
      const tilePx = cssWidth / viewport.visibleWidth;
      const rounded = (css) => Math.round(css * ratio);
      const left = rounded((cssWidth - 18 * tilePx) / 2);
      const bottom = rounded(viewport.letterbox.bottom);
      const rectWidth = rounded(18 * tilePx);
      const rectHeight = rounded(cssHeight - viewport.letterbox.top - viewport.letterbox.bottom);
      const scale = dpr / ratio;
      const rect = {
        left: Math.floor(left * scale),
        right: Math.ceil((left + rectWidth) * scale),
        top: Math.floor((image.height / scale - bottom - rectHeight) * scale),
        bottom: Math.ceil((image.height / scale - bottom) * scale),
      };

      // An upscaled canvas (DPR above the pixel-ratio cap) blends the edge line into its neighbours, and the
      // near-black terrain beside the floor line pulls the blend about 50 away from the frame grey. Upscaled 2x
      // (low's 1.5 on a DPR 3 screen) the 1 px line spreads over 2 device rows about 100 away, so finding the
      // line takes a looser match than counting stray frame pixels in the bars.
      const nearFrame = (i) => near(i, colors.frame, scale > 1 ? 60 : 16);
      const onFrameLine = (i) => near(i, colors.frame, scale > 1.5 ? 120 : scale > 1 ? 60 : 16);
      const slack = Math.ceil(scale);
      const grown = { left: rect.left - slack, right: rect.right + slack, top: rect.top - slack, bottom: rect.bottom + slack };
      const outside = { solid: 0, player: 0, frame: 0, umbo: 0, umboNear: 0 };
      const reachPx = { left: reach.left * dpr, right: reach.right * dpr, top: reach.top * dpr, bottom: reach.bottom * dpr };
      const rowCounts = [];
      const frameColumnsAt = [];
      // A frame line drawn outside the column is a run of frame grey; the scenery's pale caps only touch the grey
      // in single pixels.
      const lineRun = 4 * Math.ceil(scale);
      for (let y = 0; y < image.height; y++) {
        let frameCount = 0;
        let run = 0;
        const endRun = () => {
          if (run >= lineRun) outside.frame += run;
          run = 0;
        };
        for (let x = 0; x < image.width; x++) {
          const i = (y * image.width + x) * 4;
          if (onFrameLine(i)) frameCount++;
          const inside = x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
          const nearEdge = x >= grown.left && x < grown.right && y >= grown.top && y < grown.bottom;
          if (!inside && !nearEdge && nearFrame(i)) run++;
          else endRun();
          if (inside) continue;
          if (nearEdge && scale > 1) continue;
          if (colors.umbo.some((rgb) => near(i, rgb))) {
            outside.umbo++;
            if (x >= reachPx.left && x < reachPx.right && y >= reachPx.top && y < reachPx.bottom) outside.umboNear++;
          }
          if (near(i, colors.solid)) outside.solid++;
          if (near(i, colors.player)) outside.player++;
        }
        endRun();
        rowCounts.push(frameCount);
      }
      // A line row is mostly frame grey and stands out from the rows a few pixels away, so a band of haze in the
      // frame's hue does not count as the line.
      const half = (rect.right - rect.left) / 2;
      const gap = Math.ceil(2 * scale);
      const frameRowsAt = rowCounts.flatMap((count, y) =>
        count > half && !((rowCounts[y - gap] ?? 0) > half && (rowCounts[y + gap] ?? 0) > half) ? [y] : [],
      );
      for (let x = 0; x < image.width; x++) {
        let count = 0;
        for (let y = rect.top; y < rect.bottom; y++) if (onFrameLine((y * image.width + x) * 4)) count++;
        if (count > (rect.bottom - rect.top) / 2) frameColumnsAt.push(x);
      }
      const within = (lines, edge) => lines.some((line) => Math.abs(line - edge) <= 2 * scale);
      return {
        screen: { width: image.width, height: image.height, dpr },
        rect,
        outside,
        frameRowsAt: frameRowsAt.slice(0, 8),
        frameColumnsAt: frameColumnsAt.slice(0, 8),
        floorMarked: rect.bottom >= image.height || within(frameRowsAt, rect.bottom),
        sideMarked:
          rect.left === 0 || (within(frameColumnsAt, rect.left) && within(frameColumnsAt, rect.right)),
      };
    },
    {
      b64: png.toString('base64'),
      colors: { frame: FRAME_RGB, solid: SOLID_RGB, player: PLAYER_RGB, umbo: umboColours() },
      viewport,
      ratio,
      reach,
    },
  );
}

const COLUMN_FRAME_SIZES = [
  { width: 360, height: 900, dpr: 1 },
  { width: 360, height: 900, dpr: 2 },
  { width: 360, height: 900, dpr: 3 },
  { width: 375, height: 1000, dpr: 1 },
  { width: 375, height: 1000, dpr: 2 },
];

async function openTowerPage(page, world) {
  const url = new URL(page.url());
  url.searchParams.set('world', world);
  await page.goto(url.href);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(400);
}

async function columnFrameAt(page, outDir, label) {
  await openTowerPage(page, 'test-room');
  const state = await getState(page);
  const spawn = await frameRows(page, state);
  const spawnShot = await shoot(page, outDir, `column-frame-${label}`);
  const spawnDrawCalls = state.drawCalls;
  await openTowerPage(page, 'test-tower');
  await playReplayToEnd(page, replayText('test-tower-clear'));
  const top = await frameRows(page, await getState(page));
  const topShot = await shoot(page, outDir, `column-frame-top-${label}`);
  // The fungal world glows in Umbo's hues, so Umbo's colours count only within Umbo's reach, where a failed clip shows them.
  const clean = [spawn, top].every((r) => r.outside.solid + r.outside.player + r.outside.frame + r.outside.umboNear === 0);
  const marked = spawn.floorMarked && spawn.sideMarked && top.sideMarked;
  return {
    label,
    letterbox: state.viewport.letterbox,
    spawn,
    top,
    spawnDrawCalls,
    screenshots: [spawnShot, topShot],
    pass: clean && marked,
  };
}

async function columnFrame({ page, browser }, { outDir, device, port }) {
  const cases = [];
  if (device === 'desktop') {
    const sizes = [...COLUMN_FRAME_SIZES, { width: 1280, height: 720, dpr: 1 }, { width: 3440, height: 1440, dpr: 1 }];
    for (const { width, height, dpr } of sizes) {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
      context.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
      await context.addInitScript(START_IN_PLAY);
      const sized = await context.newPage();
      await sized.goto(`http://localhost:${port}/${devQuery()}`);
      await sized.waitForFunction(() => window.__climb !== undefined);
      cases.push(await columnFrameAt(sized, outDir, `${width}x${height}@${dpr}`));
      await context.close();
    }
  } else {
    cases.push(await columnFrameAt(page, outDir, device));
  }
  return { cases, pass: cases.every((c) => c.pass) };
}

export const towerScenarios = {
  meter,
  'column-frame': columnFrame,
  'tower-replay': towerReplay,
  'corner-band': cornerBand,
  'fall-death': fallDeath,
  'short-drop': shortDrop,
  'tower-fuzz': towerFuzz,
};
