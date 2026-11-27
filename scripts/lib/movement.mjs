import { join } from 'node:path';

const STEP_SECONDS = 1 / 120;

const getState = (page) => page.evaluate(() => window.__climb.getState());

function startTracking(page) {
  return page.evaluate(() => {
    const samples = [];
    let running = true;
    const sample = () => {
      if (!running) return;
      const { tick, player } = window.__climb.getState();
      samples.push({ tick, ...player });
      requestAnimationFrame(sample);
    };
    window.__climbTracking = () => {
      running = false;
      return samples;
    };
    requestAnimationFrame(sample);
  });
}

/** Returns one sample of the player per animation frame since `startTracking`. */
const stopTracking = (page) => page.evaluate(() => window.__climbTracking());

function waitFor(page, predicate, arg) {
  return page.waitForFunction(predicate, arg, { polling: 'raf', timeout: 10_000 });
}

const waitForMode = (page, kind) =>
  waitFor(page, (wanted) => window.__climb.getState().player.mode.kind === wanted, kind);

function rise(v, tuning) {
  const lostPerStep = tuning.gravity * STEP_SECONDS;
  const steps = Math.floor(v / lostPerStep);
  return STEP_SECONDS * (steps * v - (lostPerStep * steps * (steps + 1)) / 2);
}

const apexOf = (samples, fromY) => Math.max(...samples.map((s) => s.pos.y)) - fromY;

function isInsideSolid(pos, body, solids) {
  return solids.some(
    (s) =>
      pos.x + body.halfWidth > s.left &&
      pos.x - body.halfWidth < s.right &&
      pos.y + body.height > s.bottom &&
      pos.y < s.top,
  );
}

async function shoot(page, outDir, name) {
  const path = join(outDir, `${name}.png`);
  await page.screenshot({ path });
  return path;
}

async function walkOffSpawnLedge(page) {
  await page.keyboard.down('ArrowRight');
  await waitForMode(page, 'airborne');
  await page.keyboard.up('ArrowRight');
  await waitFor(page, () => {
    const { mode, vel } = window.__climb.getState().player;
    return mode.kind === 'grounded' && vel.x === 0;
  });
}

async function jumpFor(page, holdMs, outDir, name) {
  const start = await getState(page);
  await startTracking(page);
  const pressedAt = Date.now();
  await page.keyboard.down('Space');
  await page.waitForTimeout(Math.min(holdMs, 300));
  const screenshot = await shoot(page, outDir, name);
  await page.waitForTimeout(Math.max(0, holdMs - (Date.now() - pressedAt)));
  await page.keyboard.up('Space');
  const heldMs = Date.now() - pressedAt;
  await waitForMode(page, 'grounded');
  const samples = await stopTracking(page);
  return { start, screenshot, heldMs, apex: apexOf(samples, start.player.pos.y) };
}

async function fullJump({ page }, { outDir, device }) {
  const name = device === 'iphone-13' ? 'webkit-jump' : 'full-jump';
  const { start, screenshot, heldMs, apex } = await jumpFor(page, 600, outDir, name);
  const expectedApex = rise(start.tuning.jumpVelocity, start.tuning);
  return { screenshot, heldMs, apex, expectedApex, pass: Math.abs(apex - expectedApex) <= 0.1 };
}

async function shortJump({ page }, { outDir }) {
  const start = await getState(page);
  await startTracking(page);
  const pressedAt = Date.now();
  await page.keyboard.down('Space');
  await page.waitForTimeout(30);
  await page.keyboard.up('Space');
  const heldMs = Date.now() - pressedAt;
  await page.waitForTimeout(120);
  const screenshot = await shoot(page, outDir, 'short-jump');
  await waitForMode(page, 'grounded');
  const apex = apexOf(await stopTracking(page), start.player.pos.y);
  const fullApex = rise(start.tuning.jumpVelocity, start.tuning);
  return { screenshot, heldMs, apex, fullApex, pass: apex > 0 && apex < fullApex / 2 };
}

async function run({ page }, { outDir }) {
  await walkOffSpawnLedge(page);
  const { tuning } = await getState(page);
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(1000);
  const { player } = await getState(page);
  const screenshot = await shoot(page, outDir, 'run');
  await page.keyboard.up('ArrowRight');
  return {
    screenshot,
    speed: player.vel.x,
    runSpeed: tuning.runSpeed,
    mode: player.mode.kind,
    pass: player.mode.kind === 'grounded' && Math.abs(player.vel.x / tuning.runSpeed - 1) <= 0.02,
  };
}

async function coyote({ page }, { outDir }) {
  await startTracking(page);
  await page.keyboard.down('ArrowRight');
  await waitForMode(page, 'airborne');
  const ledgeY = (await getState(page)).world.spawn.y;
  await page.waitForTimeout(50);
  await page.keyboard.down('Space');
  await page.waitForTimeout(150);
  const screenshot = await shoot(page, outDir, 'coyote');
  await page.keyboard.up('Space');
  await page.keyboard.up('ArrowRight');
  await waitForMode(page, 'grounded');

  const samples = await stopTracking(page);
  const left = samples.findIndex((s) => s.mode.kind === 'airborne');
  const jumped = samples.findIndex(
    (s, i) => i > left && s.mode.kind === 'airborne' && s.mode.origin.via === 'jump',
  );
  const landedFirst =
    jumped > 0 && samples.slice(left, jumped).some((s) => s.mode.kind === 'grounded');
  const jump = samples[jumped];
  return {
    screenshot,
    stepsFromLedgeToJump: jumped > 0 ? jump.tick - samples[left].tick : null,
    velocityYAfterJump: jump?.vel.y ?? null,
    apexAboveLedge: apexOf(samples, ledgeY),
    pass: jumped > 0 && !landedFirst && jump.vel.y > 0 && apexOf(samples, ledgeY) > 0,
  };
}

async function buffer({ page }, { outDir }) {
  const { tuning, world } = await getState(page);
  const floorTop = Math.min(...world.solids.map((s) => s.top));
  const fallGravity = tuning.gravity * tuning.fallGravityMultiplier;
  const fallMs = Math.sqrt((2 * (world.spawn.y - floorTop)) / fallGravity) * 1000;

  await startTracking(page);
  await page.keyboard.down('ArrowRight');
  await waitForMode(page, 'airborne');
  await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(Math.max(0, fallMs - 60));
  await page.keyboard.down('Space');
  await page.waitForTimeout(150);
  const screenshot = await shoot(page, outDir, 'buffer');
  await page.keyboard.up('Space');
  await waitForMode(page, 'grounded');

  const samples = await stopTracking(page);
  const buffered = samples.findIndex(
    (s) => s.mode.kind === 'airborne' && s.mode.bufferedJump !== null,
  );
  const jumped = samples.findIndex(
    (s, i) => i > buffered && s.mode.kind === 'airborne' && s.mode.origin.via === 'jump',
  );
  const groundedBetween =
    buffered >= 0 &&
    jumped > 0 &&
    samples.slice(buffered, jumped).some((s) => s.mode.kind === 'grounded');
  const jump = samples[jumped];
  const riseSinceLanding = jump ? jump.pos.y - floorTop : null;
  const maxRiseInTwoSteps = 2 * tuning.jumpVelocity * STEP_SECONDS;
  return {
    screenshot,
    stepsFromPressToJump: buffered >= 0 && jumped > 0 ? jump.tick - samples[buffered].tick : null,
    riseSinceLanding,
    pass:
      buffered >= 0 &&
      jumped > 0 &&
      !groundedBetween &&
      jump.vel.y > 0 &&
      riseSinceLanding <= maxRiseInTwoSteps,
  };
}

async function wallSlide({ page }, { outDir }) {
  const { tuning } = await getState(page);
  await startTracking(page);
  await page.keyboard.down('ArrowLeft');
  await waitFor(page, () => {
    const { pos, vel } = window.__climb.getState().player;
    return vel.x === 0 && pos.x < 2;
  });
  await page.keyboard.down('Space');
  await waitForMode(page, 'wallSlide');
  await page.waitForTimeout(300);
  const screenshot = await shoot(page, outDir, 'wall-slide');
  const during = (await getState(page)).player;
  await waitForMode(page, 'grounded');
  await page.keyboard.up('Space');
  await page.keyboard.up('ArrowLeft');

  const sliding = (await stopTracking(page)).filter((s) => s.mode.kind === 'wallSlide');
  const fastest = Math.min(...sliding.map((s) => s.vel.y));
  const settled = sliding.slice(8);
  return {
    screenshot,
    modeAtScreenshot: during.mode,
    slideFrames: sliding.length,
    fastestFall: fastest,
    wallSlideSpeed: tuning.wallSlideSpeed,
    pass:
      during.mode.kind === 'wallSlide' &&
      settled.length > 20 &&
      settled.every((s) => s.vel.y === -tuning.wallSlideSpeed) &&
      fastest >= -tuning.wallSlideSpeed,
  };
}

async function wallClimb({ page }, { outDir }) {
  const { world } = await getState(page);
  const tops = world.solids.map((s) => s.top);
  const boundaryTop = Math.max(...tops);
  const topLedge = Math.max(...tops.filter((top) => top < boundaryTop));

  await page.keyboard.down('ArrowRight');
  await waitFor(page, () => {
    const { mode, pos } = window.__climb.getState().player;
    return mode.kind === 'grounded' && pos.x > 15;
  });
  await page.keyboard.down('Space');

  let wallJumps = 0;
  let heading = 1;
  const deadline = Date.now() + 20_000;
  let player;
  while (Date.now() < deadline) {
    player = (await getState(page)).player;
    if (player.mode.kind === 'grounded' && player.pos.y === topLedge) break;
    if (player.mode.kind === 'wallSlide' && player.mode.side === heading) {
      heading = -heading;
      await page.keyboard.up('Space');
      await page.keyboard.down(heading === 1 ? 'ArrowRight' : 'ArrowLeft');
      await page.keyboard.up(heading === 1 ? 'ArrowLeft' : 'ArrowRight');
      await page.keyboard.down('Space');
      wallJumps++;
    }
  }
  for (const key of ['Space', 'ArrowLeft', 'ArrowRight']) await page.keyboard.up(key);
  await page.waitForTimeout(200);
  const screenshot = await shoot(page, outDir, 'wall-climb');
  player = (await getState(page)).player;
  return {
    screenshot,
    wallJumps,
    topLedge,
    position: player.pos,
    mode: player.mode.kind,
    pass: player.mode.kind === 'grounded' && player.pos.y === topLedge && wallJumps >= 2,
  };
}

function mulberry32(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function fuzz({ page }, { outDir }) {
  const FUZZ_MS = 30_000;
  const KEYS = ['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'KeyA', 'KeyD', 'KeyW', 'KeyZ'];
  const { body, world } = await getState(page);
  const random = mulberry32(42);
  await startTracking(page);

  const held = new Set();
  let events = 0;
  const end = Date.now() + FUZZ_MS;
  while (Date.now() < end) {
    const key = KEYS[Math.floor(random() * KEYS.length)];
    if (held.has(key)) {
      held.delete(key);
      await page.keyboard.up(key);
    } else {
      held.add(key);
      await page.keyboard.down(key);
    }
    events++;
    await page.waitForTimeout(10 + random() * 90);
  }
  for (const key of held) await page.keyboard.up(key);

  const samples = await stopTracking(page);
  const inside = samples.filter((s) => isInsideSolid(s.pos, body, world.solids));
  const modes = [...new Set(samples.map((s) => s.mode.kind))];
  const screenshot = await shoot(page, outDir, 'fuzz');
  return {
    screenshot,
    seed: 42,
    events,
    frames: samples.length,
    modesSeen: modes,
    framesInsideSolid: inside.length,
    firstInside: inside[0] ?? null,
    pass: inside.length === 0 && samples.length > 0 && modes.length >= 2,
  };
}

async function tour(session, options) {
  const jump = await fullJump(session, options);
  await waitForMode(session.page, 'grounded');
  const tap = await shortJump(session, options);
  await waitForMode(session.page, 'grounded');
  const slide = await wallSlide(session, options);
  const climb = await wallClimb(session, options);
  const screenshot = await shoot(session.page, options.outDir, 'tour');
  return {
    screenshot,
    fullJump: jump,
    shortJump: tap,
    wallSlide: slide,
    wallClimb: climb,
    pass: jump.pass && tap.pass && slide.pass && climb.pass,
  };
}

export const movementScenarios = {
  run,
  'full-jump': fullJump,
  'short-jump': shortJump,
  coyote,
  buffer,
  'wall-slide': wallSlide,
  'wall-climb': wallClimb,
  fuzz,
  tour,
};
