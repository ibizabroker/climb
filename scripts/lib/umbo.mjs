import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const COLUMN_WIDTH = 18;
const FRAME_MS = 1000 / 60;
const CROP_TILES = 2;
const ZOOM_TARGET_PX = 640;
/** UMBO.unitsPerTile in src/art/umbo/spec.ts. */
const UNITS_PER_TILE = 80;
/** The rig's 25 ms blend moves the drawn root at most 0.05 tiles past the body in one simulation step. */
const DRIFT_TILES_PER_STEP = 0.05;

const getState = (page) => page.evaluate(() => window.__climb.getState());
const press = (page, button, down) =>
  page.evaluate((event) => window.__climb.scriptInput([event]), { step: 0, button, down });

export function bodyScreenRectPx(pos, body, viewport, screen) {
  const contentHeight = screen.height - viewport.letterbox.top - viewport.letterbox.bottom;
  const pixelsPerTile = contentHeight / viewport.visibleHeight;
  const leftEdge = COLUMN_WIDTH / 2 - viewport.visibleWidth / 2;
  const toX = (x) => (x - leftEdge) * pixelsPerTile;
  const toY = (y, cameraY) =>
    viewport.letterbox.top + (cameraY + viewport.visibleHeight / 2 - y) * pixelsPerTile;
  return {
    pixelsPerTile,
    at: (cameraY) => ({
      left: toX(pos.x - body.halfWidth),
      right: toX(pos.x + body.halfWidth),
      top: toY(pos.y + body.height, cameraY),
      bottom: toY(pos.y, cameraY),
    }),
  };
}

/** The HUD and the touch controls, drawn in white and pale grey over the game. */
export const OVERLAYS = ['#meter', '[data-stick]', '[data-button]', '.menu-pause'];

const MATCHERS = {
  collisionBox: ([r, g, b]) => r > 200 && g < 90 && b > 200,
  /** The violet palette's white body, the ink look's dark body, or the cap look's lavender-grey body (the default look). */
  umboBody: ([r, g, b]) =>
    (r > 225 && g > 235 && b > 245) ||
    (Math.abs(r - 0x2b) < 10 && Math.abs(g - 0x24) < 10 && Math.abs(b - 0x33) < 10) ||
    // The HUD's pale grey text blends to within 10 of this body colour, but its green never falls below its red.
    (Math.abs(r - 0xcf) < 8 && Math.abs(g - 0xc9) < 8 && Math.abs(b - 0xdb) < 8 && r - g >= 3),
};

/** Bounding box, in image pixels, of the pixels a matcher accepts, outside the page elements `exclude` selects. */
export function pixelBox(page, png, matcher, exclude = []) {
  return page.evaluate(
    async ({ b64, source, exclude }) => {
      const matches = new Function(`return ${source}`)();
      const image = new Image();
      image.src = `data:image/png;base64,${b64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const { data } = ctx.getImageData(0, 0, image.width, image.height);
      const scale = image.width / innerWidth;
      const skipped = exclude
        .flatMap((selector) => [...document.querySelectorAll(selector)])
        .map((element) => element.getBoundingClientRect())
        .filter((r) => r.width > 0)
        .map((r) => ({ left: r.left * scale, right: r.right * scale, top: r.top * scale, bottom: r.bottom * scale }));
      const box = { left: image.width, right: 0, top: image.height, bottom: 0 };
      let pixels = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (!matches([data[i], data[i + 1], data[i + 2]])) continue;
        const x = (i / 4) % image.width;
        const y = Math.floor(i / 4 / image.width);
        if (skipped.some((r) => x >= r.left && x < r.right && y >= r.top && y < r.bottom)) continue;
        box.left = Math.min(box.left, x);
        box.right = Math.max(box.right, x + 1);
        box.top = Math.min(box.top, y);
        box.bottom = Math.max(box.bottom, y + 1);
        pixels++;
      }
      return { pixels, box: pixels > 0 ? box : null, screen: { width: image.width, height: image.height } };
    },
    { b64: png.toString('base64'), source: MATCHERS[matcher].toString(), exclude },
  );
}

/** Ticks the debug panel's collision box, opening the panel first. */
export async function showCollisionBox(page) {
  const root = page.locator('.lil-gui.lil-root');
  if (!(await root.isVisible())) await page.keyboard.press('Backquote');
  if (await root.evaluate((element) => element.classList.contains('lil-closed'))) {
    await root.locator('.lil-title').first().click();
  }
  await page
    .locator('.lil-gui .lil-controller', { has: page.locator('.lil-name', { hasText: /^collision box$/ }) })
    .locator('input')
    .check();
  await page.waitForTimeout(100);
}

async function playerClip(page) {
  const { player, body, viewport, camera } = await getState(page);
  const screen = page.viewportSize();
  const rect = bodyScreenRectPx(player.pos, body, viewport, screen);
  const box = rect.at(camera.y);
  const half = CROP_TILES * rect.pixelsPerTile;
  const cx = (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  const x = Math.max(0, Math.min(screen.width - 2 * half, cx - half));
  const y = Math.max(0, Math.min(screen.height - 2 * half, cy - half));
  return { x, y, width: 2 * half, height: 2 * half };
}

/** Saves the device pixels inside `clip`, enlarged without smoothing so each one stays visible. */
export async function shootZoomed(page, path, clip) {
  const png = await page.screenshot({ clip });
  const zoomed = await page.evaluate(
    async ({ b64, target }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${b64}`;
      await image.decode();
      const scale = Math.max(1, Math.round(target / image.width));
      const canvas = document.createElement('canvas');
      canvas.width = image.width * scale;
      canvas.height = image.height * scale;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png').split(',')[1];
    },
    { b64: png.toString('base64'), target: ZOOM_TARGET_PX },
  );
  writeFileSync(path, Buffer.from(zoomed, 'base64'));
  return png;
}

/** Saves the device pixels around the player, enlarged. */
export const shootPlayer = async (page, path) => shootZoomed(page, path, await playerClip(page));

/** Far enough ahead that a slow host cannot pass it first. The loop drops the jump like any long frame. */
const PAUSE_LEAD_MS = 5000;

export async function freezeClock(page) {
  await page.waitForTimeout(400);
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + PAUSE_LEAD_MS);
}

async function frame(page) {
  await page.clock.runFor(FRAME_MS);
  return getState(page);
}

export async function until(page, predicate, label, maxFrames = 900) {
  for (let i = 0; i < maxFrames; i++) {
    const state = await frame(page);
    if (predicate(state.player, state)) return state;
  }
  throw new Error(`never reached "${label}"`);
}

/**
 * Walks Umbo through every pose in the test room on a clock the harness owns, so each
 * screenshot shows a known simulation step whatever the host load.
 */
async function umboPoses({ page }, { outDir, device }) {
  const url = new URL(page.url());
  url.searchParams.set('world', 'test-room');
  await page.goto(url.href);
  await page.waitForFunction(() => window.__climb !== undefined);
  await freezeClock(page);

  const { tuning } = await getState(page);
  const shots = {};
  const checks = {};
  const capture = async (pose, state, ok) => {
    const path = join(outDir, `${device}-${pose}.png`);
    const png = await shootPlayer(page, path);
    const [umbo, box] = await Promise.all([
      pixelBox(page, png, 'umboBody'),
      pixelBox(page, png, 'collisionBox'),
    ]);
    shots[pose] = { path, tick: state.tick, mode: state.player.mode.kind, vel: state.player.vel, umboPixels: umbo.pixels };
    checks[pose] = ok && umbo.pixels > 0 && box.pixels === 0;
  };

  const idle = await until(page, (_, s) => s.tick >= 90, 'idle');
  await capture('idle', idle, idle.player.mode.kind === 'grounded' && idle.player.vel.x === 0);

  await press(page, 'left', true);
  await until(page, (p) => p.vel.x === 0 && p.pos.x < 2, 'against the left wall');
  await press(page, 'jump', true);
  const slide = await until(page, (p) => p.mode.kind === 'wallSlide' && p.mode.steps >= 45, 'wall slide');
  await capture('wall-slide', slide, slide.player.vel.y === -tuning.wallSlideSpeed);

  await press(page, 'jump', false);
  const trail = [await frame(page)];
  await press(page, 'jump', true);
  const wallJump = await until(page, (p, s) => {
    trail.push(s);
    return p.mode.kind === 'airborne' && p.mode.origin.via === 'wallJump' && p.mode.steps >= 4;
  }, 'wall jump');
  const drawnX = (s) => s.player.pos.x + (s.pose.facing * s.pose.x) / UNITS_PER_TILE;
  const driftPerStep = Math.max(
    ...trail.slice(1).map((s, i) => {
      const before = trail[i];
      const drift = Math.abs(drawnX(s) - drawnX(before) - (s.player.pos.x - before.player.pos.x));
      return drift / Math.max(1, s.tick - before.tick);
    }),
  );
  const fromSlide = trail[0].player.mode.kind === 'wallSlide';
  await capture('wall-jump', wallJump, fromSlide && driftPerStep <= DRIFT_TILES_PER_STEP);
  shots['wall-jump'].drawnDriftTilesPerStep = driftPerStep;
  await press(page, 'jump', false);
  await press(page, 'left', false);

  await press(page, 'right', true);
  const run = await until(
    page,
    (p) => p.mode.kind === 'grounded' && p.vel.x === tuning.runSpeed && p.pos.x > 7.5,
    'run',
  );
  await capture('run', run, true);
  await until(page, (p) => p.pos.x >= 10.2, 'clear floor');
  await press(page, 'right', false);
  await until(page, (p) => p.vel.x === 0, 'stopped');

  await press(page, 'jump', true);
  const rise = await until(page, (p) => p.mode.kind === 'airborne' && p.mode.steps >= 10, 'rise');
  await capture('rise', rise, rise.player.vel.y > tuning.jumpVelocity / 2);
  const apex = await until(page, (p) => p.vel.y <= 0.5, 'apex');
  await capture('apex', apex, apex.player.mode.kind === 'airborne' && Math.abs(apex.player.vel.y) <= 1.5);
  const fall = await until(page, (p) => p.vel.y <= -14, 'fall');
  await capture('fall', fall, fall.player.mode.kind === 'airborne');
  const landed = await until(page, (p) => p.mode.kind === 'grounded', 'landing');
  const squashed = await until(page, (_, s) => s.tick >= landed.tick + 4, 'landing squash');
  await capture('landing', squashed, squashed.player.mode.kind === 'grounded');
  await press(page, 'jump', false);

  const full = join(outDir, `${device}-umbo.png`);
  await page.screenshot({ path: full });
  return { screenshot: full, shots, checks, pass: Object.values(checks).every(Boolean) };
}
umboPoses.clock = true;

export const umboScenarios = { 'umbo-poses': umboPoses };
