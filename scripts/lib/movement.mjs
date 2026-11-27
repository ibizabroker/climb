import { join } from 'node:path';

const STEP_HZ = 120;
const STEP_SECONDS = 1 / STEP_HZ;
const TAP_STEPS = 4;
const WAIT_MS = 60_000;

const msToSteps = (ms) => Math.round((ms * STEP_HZ) / 1000);

const getState = (page) => page.evaluate(() => window.__climb.getState());

/**
 * Schedules input by simulation step, so it lands on the same steps at any frame rate.
 * Returns the tick that step 0 counts from. The event at step k shows first in the state at tick base + k + 1.
 */
const scriptInput = (page, events) =>
  page.evaluate((scripted) => window.__climb.scriptInput(scripted), events);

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

/** Returns one sample of the player per animation frame since `startTracking`. The loop caps a frame at 8 steps, so two samples are never further apart. */
const stopTracking = (page) => page.evaluate(() => window.__climbTracking());

function waitFor(page, predicate, arg) {
  return page.waitForFunction(predicate, arg, { polling: 'raf', timeout: WAIT_MS });
}

const waitForMode = (page, kind) =>
  waitFor(page, (wanted) => window.__climb.getState().player.mode.kind === wanted, kind);

const waitForTick = (page, tick) =>
  waitFor(page, (wanted) => window.__climb.getState().tick >= wanted, tick);

const waitForLandingAfter = (page, tick) =>
  waitFor(
    page,
    (after) => {
      const state = window.__climb.getState();
      return state.tick > after && state.player.mode.kind === 'grounded';
    },
    tick,
  );

const isAirborneVia = (sample, via) =>
  sample.mode.kind === 'airborne' && sample.mode.origin.via === via;

/** The tick of the state that began an airborne sample's phase. */
const phaseStart = (sample) => sample.tick - sample.mode.steps;

function rise(v, tuning) {
  const lostPerStep = tuning.gravity * STEP_SECONDS;
  const steps = Math.floor(v / lostPerStep);
  return STEP_SECONDS * (steps * v - (lostPerStep * steps * (steps + 1)) / 2);
}

function riseWhenHeldFor(heldSteps, tuning) {
  const lostPerStep = tuning.gravity * STEP_SECONDS;
  let height = 0;
  let v = tuning.jumpVelocity;
  for (let i = 1; i < heldSteps; i++) {
    v -= lostPerStep;
    height += v * STEP_SECONDS;
  }
  return height + rise(Math.min(v, tuning.jumpVelocity * tuning.jumpCutMultiplier), tuning);
}

/** Steps until a body in free fall from `sample` stands on a floor at `floorTop`. */
function stepsToLand(sample, floorTop, tuning) {
  let y = sample.pos.y;
  let vy = sample.vel.y;
  for (let steps = 1; steps < 10_000; steps++) {
    const gravity = vy > 0 ? tuning.gravity : tuning.gravity * tuning.fallGravityMultiplier;
    vy = Math.max(vy - gravity * STEP_SECONDS, -tuning.maxFallSpeed);
    y += vy * STEP_SECONDS;
    if (y <= floorTop) return steps;
  }
  throw new Error('the body never lands');
}

const apexOf = (samples, fromY) => Math.max(...samples.map((s) => s.pos.y)) - fromY;

/** The apex can fall between two samples 8 steps apart, which hides at most this much height. */
const APEX_TOLERANCE = 0.05;

const floorTopOf = (world) => Math.min(...world.solids.map((s) => s.top));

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

/**
 * Walks right off the spawn ledge on a fresh page and reloads. Returns the steps, counted from the
 * first step of the walk, that leave the ledge and that land on the floor. A fresh page repeats them exactly.
 */
async function timeLedgeWalk(page) {
  const { world, tuning } = await getState(page);
  await startTracking(page);
  const base = await scriptInput(page, [{ step: 0, button: 'right', down: true }]);
  await waitFor(
    page,
    (ledgeY) => {
      const { mode, pos } = window.__climb.getState().player;
      return mode.kind === 'grounded' && pos.y < ledgeY;
    },
    world.spawn.y,
  );
  const falling = (await stopTracking(page)).filter((s) => isAirborneVia(s, 'ledge'));
  const last = falling.at(-1);
  if (!last) throw new Error('no sample of the fall from the spawn ledge');
  const landTick = last.tick + stepsToLand(last, floorTopOf(world), tuning);

  await page.reload();
  await page.waitForFunction(() => window.__climb !== undefined);
  return { leaveStep: phaseStart(last) - base - 1, landStep: landTick - base - 1 };
}

async function fullJump({ page }, { outDir, device }) {
  const name = device === 'iphone-13' ? 'webkit-jump' : 'full-jump';
  const start = await getState(page);
  await startTracking(page);
  await page.keyboard.down('Space');
  await waitForMode(page, 'airborne');
  const screenshot = await shoot(page, outDir, name);
  await waitFor(page, () => {
    const { mode, vel } = window.__climb.getState().player;
    return mode.kind !== 'airborne' || vel.y <= 0;
  });
  await page.keyboard.up('Space');
  await waitForMode(page, 'grounded');
  const apex = apexOf(await stopTracking(page), start.player.pos.y);
  const expectedApex = rise(start.tuning.jumpVelocity, start.tuning);
  return { screenshot, apex, expectedApex, pass: Math.abs(apex - expectedApex) <= APEX_TOLERANCE };
}

async function shortJump({ page }, { outDir }) {
  const start = await getState(page);
  await startTracking(page);
  const base = await scriptInput(page, [
    { step: 0, button: 'jump', down: true },
    { step: TAP_STEPS, button: 'jump', down: false },
  ]);
  await waitForTick(page, base + TAP_STEPS + 1);
  const screenshot = await shoot(page, outDir, 'short-jump');
  await waitForLandingAfter(page, base + TAP_STEPS);
  const samples = await stopTracking(page);

  const jump = samples.find((s) => isAirborneVia(s, 'jump'));
  const apex = apexOf(samples, start.player.pos.y);
  const expectedApex = riseWhenHeldFor(TAP_STEPS, start.tuning);
  const fullApex = rise(start.tuning.jumpVelocity, start.tuning);
  return {
    screenshot,
    heldSteps: TAP_STEPS,
    jumpStep: jump ? phaseStart(jump) - base - 1 : null,
    apex,
    expectedApex,
    fullApex,
    pass:
      jump !== undefined &&
      phaseStart(jump) === base + 1 &&
      Math.abs(apex - expectedApex) <= APEX_TOLERANCE &&
      apex < fullApex / 2,
  };
}

async function run({ page }, { outDir }) {
  const MEASURED_STEPS = 60;
  const { tuning, world } = await getState(page);
  const floorTop = floorTopOf(world);
  const rampSteps = Math.ceil(tuning.runSpeed / (tuning.runAcceleration * STEP_SECONDS));

  await startTracking(page);
  await scriptInput(page, [{ step: 0, button: 'right', down: true }]);
  const landed = await waitFor(
    page,
    (floor) => {
      const state = window.__climb.getState();
      const { mode, pos } = state.player;
      return mode.kind === 'grounded' && pos.y === floor ? state.tick : false;
    },
    floorTop,
  );
  const fromTick = (await landed.jsonValue()) + rampSteps;
  await waitForTick(page, fromTick + MEASURED_STEPS);
  const screenshot = await shoot(page, outDir, 'run');
  const samples = await stopTracking(page);
  await scriptInput(page, [{ step: 0, button: 'right', down: false }]);

  const measured = samples.filter((s) => s.tick >= fromTick && s.tick <= fromTick + MEASURED_STEPS);
  const first = measured[0];
  const last = measured.at(-1);
  const steps = first ? last.tick - first.tick : 0;
  const speed = steps > 0 ? (last.pos.x - first.pos.x) / (steps * STEP_SECONDS) : null;
  return {
    screenshot,
    steps,
    tiles: first ? last.pos.x - first.pos.x : null,
    speed,
    runSpeed: tuning.runSpeed,
    pass:
      steps >= MEASURED_STEPS / 2 &&
      measured.every((s) => s.mode.kind === 'grounded') &&
      Math.abs(speed / tuning.runSpeed - 1) <= 0.005,
  };
}

async function coyote({ page }, { outDir }) {
  const { tuning, world } = await getState(page);
  const coyoteSteps = msToSteps(tuning.coyoteMs);
  const { leaveStep } = await timeLedgeWalk(page);
  const pressStep = leaveStep + coyoteSteps;

  await startTracking(page);
  const base = await scriptInput(page, [
    { step: 0, button: 'right', down: true },
    { step: pressStep, button: 'jump', down: true },
    { step: pressStep + 30, button: 'jump', down: false },
    { step: pressStep + 30, button: 'right', down: false },
  ]);
  await waitForTick(page, base + pressStep + 4);
  const screenshot = await shoot(page, outDir, 'coyote');
  await waitForLandingAfter(page, base + pressStep + 1);
  const samples = await stopTracking(page);

  const jumped = samples.findIndex((s) => isAirborneVia(s, 'jump'));
  const beforeJump = samples.slice(0, Math.max(jumped, 0));
  const offLedge = beforeJump.findLast((s) => isAirborneVia(s, 'ledge'));
  const leaveTick = offLedge ? phaseStart(offLedge) : null;
  const jumpTick = jumped >= 0 ? phaseStart(samples[jumped]) : null;
  const stepsFromLedgeToJump = leaveTick !== null && jumpTick !== null ? jumpTick - leaveTick : null;
  const landedFirst = beforeJump.some((s) => s.tick > leaveTick && s.mode.kind === 'grounded');
  return {
    screenshot,
    coyoteSteps,
    pressStep,
    originBeforeJump: offLedge?.mode.origin.via ?? null,
    stepsFromLedgeToJump,
    apexAboveLedge: apexOf(samples, world.spawn.y),
    pass:
      stepsFromLedgeToJump !== null &&
      !landedFirst &&
      stepsFromLedgeToJump >= 1 &&
      stepsFromLedgeToJump <= coyoteSteps,
  };
}

async function buffer({ page }, { outDir }) {
  const { tuning, world } = await getState(page);
  const bufferSteps = msToSteps(tuning.jumpBufferMs);
  const { landStep } = await timeLedgeWalk(page);
  const pressStep = landStep - bufferSteps;

  await startTracking(page);
  const base = await scriptInput(page, [
    { step: 0, button: 'right', down: true },
    { step: pressStep, button: 'jump', down: true },
    { step: landStep + 30, button: 'jump', down: false },
    { step: landStep + 30, button: 'right', down: false },
  ]);
  await waitForTick(page, base + landStep + 4);
  const screenshot = await shoot(page, outDir, 'buffer');
  await waitForLandingAfter(page, base + landStep + 1);
  const samples = await stopTracking(page);

  const jumped = samples.findIndex((s) => isAirborneVia(s, 'jump'));
  const beforeJump = samples.slice(0, Math.max(jumped, 0));
  const buffered = beforeJump.findLast(
    (s) => isAirborneVia(s, 'ledge') && s.mode.bufferedJump !== null,
  );
  const pressTick = buffered ? buffered.tick - buffered.mode.bufferedJump : null;
  const landTick = buffered
    ? buffered.tick + stepsToLand(buffered, floorTopOf(world), tuning)
    : null;
  const jumpTick = jumped >= 0 ? phaseStart(samples[jumped]) : null;
  const stoodFirst = beforeJump.some((s) => s.tick > pressTick && s.mode.kind === 'grounded');
  return {
    screenshot,
    bufferSteps,
    pressStep,
    stepsFromPressToJump: pressTick !== null && jumpTick !== null ? jumpTick - pressTick : null,
    stepsFromLandingToJump: landTick !== null && jumpTick !== null ? jumpTick - landTick : null,
    pass:
      pressTick !== null &&
      jumpTick !== null &&
      !stoodFirst &&
      jumpTick === landTick &&
      jumpTick - pressTick >= 1 &&
      jumpTick - pressTick <= bufferSteps,
  };
}

async function wallSlide({ page }, { outDir }) {
  const MIN_SLIDE_STEPS = 60;
  const { tuning } = await getState(page);
  const rampSteps = Math.ceil(
    tuning.wallSlideSpeed / (tuning.gravity * tuning.fallGravityMultiplier * STEP_SECONDS),
  );
  await startTracking(page);
  await page.keyboard.down('ArrowLeft');
  await waitFor(page, () => {
    const { pos, vel } = window.__climb.getState().player;
    return vel.x === 0 && pos.x < 2;
  });
  await page.keyboard.down('Space');
  await waitForMode(page, 'wallSlide');
  const before = (await getState(page)).player;
  const screenshot = await shoot(page, outDir, 'wall-slide');
  const after = (await getState(page)).player;
  await waitForMode(page, 'grounded');
  await page.keyboard.up('Space');
  await page.keyboard.up('ArrowLeft');

  const sliding = (await stopTracking(page)).filter((s) => s.mode.kind === 'wallSlide');
  const settled = sliding.filter((s) => s.tick >= sliding[0].tick + rampSteps);
  const first = settled[0];
  const last = settled.at(-1);
  const steps = first ? last.tick - first.tick : 0;
  const speed = steps > 0 ? (first.pos.y - last.pos.y) / (steps * STEP_SECONDS) : null;
  return {
    screenshot,
    modeAtScreenshot: after.mode,
    slideSteps: steps,
    slideSpeed: speed,
    fastestFall: Math.min(...sliding.map((s) => s.vel.y)),
    wallSlideSpeed: tuning.wallSlideSpeed,
    pass:
      before.mode.kind === 'wallSlide' &&
      after.mode.kind === 'wallSlide' &&
      steps >= MIN_SLIDE_STEPS &&
      settled.every((s) => s.vel.y === -tuning.wallSlideSpeed) &&
      Math.abs(speed / tuning.wallSlideSpeed - 1) <= 0.005,
  };
}

/**
 * Runs in the page. Once per frame it reads the state and answers a wall slide with a turn and a
 * jump on the next step, so its reaction time is at most one frame of steps on any host.
 */
function installClimbPolicy({ topLedge, maxSteps }) {
  const climb = window.__climb;
  const policy = { phase: 'approach', gaveUp: false };
  const startTick = climb.getState().tick;
  let heading = 1;
  climb.scriptInput([{ step: 0, button: 'right', down: true }]);

  const act = () => {
    const { tick, player } = climb.getState();
    const { mode, pos } = player;
    if (mode.kind === 'grounded' && pos.y === topLedge) {
      climb.scriptInput(['jump', 'left', 'right'].map((button) => ({ step: 0, button, down: false })));
      policy.phase = 'done';
      return;
    }
    if (tick - startTick > maxSteps) {
      policy.gaveUp = true;
      return;
    }
    if (policy.phase === 'approach' && mode.kind === 'grounded' && pos.x > 15) {
      climb.scriptInput([{ step: 0, button: 'jump', down: true }]);
      policy.phase = 'climb';
    } else if (policy.phase === 'climb' && mode.kind === 'wallSlide' && mode.side === heading) {
      heading = -heading;
      climb.scriptInput([
        { step: 0, button: 'jump', down: false },
        { step: 0, button: heading === 1 ? 'left' : 'right', down: false },
        { step: 0, button: heading === 1 ? 'right' : 'left', down: true },
        { step: 0, button: 'jump', down: true },
      ]);
    }
    requestAnimationFrame(act);
  };
  window.__climbPolicy = policy;
  requestAnimationFrame(act);
}

async function wallClimb({ page }, { outDir }) {
  const MAX_STEPS = 20 * STEP_HZ;
  const { world } = await getState(page);
  const tops = world.solids.map((s) => s.top);
  const boundaryTop = Math.max(...tops);
  const topLedge = Math.max(...tops.filter((top) => top < boundaryTop));

  await startTracking(page);
  await page.evaluate(installClimbPolicy, { topLedge, maxSteps: MAX_STEPS });
  await waitFor(page, () => window.__climbPolicy.phase === 'done' || window.__climbPolicy.gaveUp);
  const samples = await stopTracking(page);
  const screenshot = await shoot(page, outDir, 'wall-climb');
  const { player } = await getState(page);

  const wallJumps = new Set(samples.filter((s) => isAirborneVia(s, 'wallJump')).map(phaseStart));
  return {
    screenshot,
    wallJumps: wallJumps.size,
    steps: samples.at(-1).tick - samples[0].tick,
    topLedge,
    position: player.pos,
    mode: player.mode.kind,
    pass: player.mode.kind === 'grounded' && player.pos.y === topLedge && wallJumps.size >= 2,
  };
}

/** Real key events for one key of each button. Every wait is on the state, so host speed does not matter. */
async function keyboard({ page }, { outDir }) {
  const velocityX = (sign) =>
    waitFor(page, (wanted) => Math.sign(window.__climb.getState().player.vel.x) === wanted, sign);

  await page.keyboard.down('ArrowRight');
  await velocityX(1);
  await page.keyboard.up('ArrowRight');
  await velocityX(0);
  await page.keyboard.down('KeyA');
  await velocityX(-1);
  await page.keyboard.up('KeyA');
  await velocityX(0);
  await waitForMode(page, 'grounded');

  await startTracking(page);
  await page.keyboard.down('Space');
  await waitForMode(page, 'airborne');
  const screenshot = await shoot(page, outDir, 'keyboard');
  await page.keyboard.up('Space');
  await waitForMode(page, 'grounded');
  const samples = await stopTracking(page);
  const jumped = samples.some((s) => isAirborneVia(s, 'jump'));
  return { screenshot, jumped, pass: jumped };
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
  keyboard,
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
