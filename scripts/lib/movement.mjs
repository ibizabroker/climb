import { join } from 'node:path';
import { devQuery } from './browser.mjs';

const STEP_HZ = 120;
const STEP_SECONDS = 1 / STEP_HZ;
const TAP_STEPS = 4;
const WAIT_MS = 60_000;

const msToSteps = (ms) => Math.round((ms * STEP_HZ) / 1000);

export const getState = (page) => page.evaluate(() => window.__climb.getState());

export const scriptInput = (page, events) =>
  page.evaluate((scripted) => window.__climb.scriptInput(scripted), events);

export function startTracking(page) {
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

export const stopTracking = (page) => page.evaluate(() => window.__climbTracking());

export function waitFor(page, predicate, arg) {
  return page.waitForFunction(predicate, arg, { polling: 'raf', timeout: WAIT_MS });
}

export const waitForMode = (page, kind) =>
  waitFor(page, (wanted) => window.__climb.getState().player.mode.kind === wanted, kind);

export const waitForTick = (page, tick) =>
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

const MAX_STEPS_PER_FRAME = 8;

const tickAfterStep = (base, step) => base + step + 1;
const stepBeforeTick = (base, tick) => tick - base - 1;

const isAirborneVia = (sample, via) =>
  sample.mode.kind === 'airborne' && sample.mode.origin.via === via;

const phaseStartTick = (sample) => sample.tick - sample.mode.steps;

export function rise(v, tuning) {
  const lostPerStep = tuning.gravity * STEP_SECONDS;
  const steps = Math.floor(v / lostPerStep);
  return STEP_SECONDS * (steps * v - (lostPerStep * steps * (steps + 1)) / 2);
}

export function riseWhenHeldFor(heldSteps, tuning) {
  const lostPerStep = tuning.gravity * STEP_SECONDS;
  let height = 0;
  let v = tuning.jumpVelocity;
  for (let i = 1; i < heldSteps; i++) {
    v -= lostPerStep;
    height += v * STEP_SECONDS;
  }
  return height + rise(Math.min(v, tuning.jumpVelocity * tuning.jumpCutMultiplier), tuning);
}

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

export const apexOf = (samples, fromY) => Math.max(...samples.map((s) => s.pos.y)) - fromY;

export function apexHiddenBetweenSamples(tuning) {
  const stepsFromNearestSample = MAX_STEPS_PER_FRAME / 2;
  const fallGravity = tuning.gravity * tuning.fallGravityMultiplier;
  return (fallGravity / 2) * (stepsFromNearestSample * STEP_SECONDS) ** 2;
}

const floorTopOf = (world) => Math.min(...world.solids.map((s) => s.top));

export function isInsideSolid(pos, body, solids) {
  return solids.some(
    (s) =>
      pos.x + body.halfWidth > s.left &&
      pos.x - body.halfWidth < s.right &&
      pos.y + body.height > s.bottom &&
      pos.y < s.top,
  );
}

export async function shoot(page, outDir, name) {
  const path = join(outDir, `${name}.png`);
  await page.screenshot({ path });
  return path;
}

async function openTestRoom(page) {
  const url = new URL(page.url());
  url.searchParams.set('world', 'test-room');
  await page.goto(url.href);
  await page.waitForFunction(() => window.__climb !== undefined);
}

const inTestRoom =
  (scenario) =>
  async (session, options) => {
    await openTestRoom(session.page);
    return scenario(session, options);
  };

async function reloadPage(page) {
  await page.reload();
  await page.waitForFunction(() => window.__climb !== undefined);
}

async function timeLedgeWalkThenReload(page) {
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

  await reloadPage(page);
  return { leaveStep: stepBeforeTick(base, phaseStartTick(last)), landStep: stepBeforeTick(base, landTick) };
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
  return {
    screenshot,
    apex,
    expectedApex,
    pass: Math.abs(apex - expectedApex) <= apexHiddenBetweenSamples(start.tuning),
  };
}

async function shortJump({ page }, { outDir }) {
  const start = await getState(page);
  await startTracking(page);
  const base = await scriptInput(page, [
    { step: 0, button: 'jump', down: true },
    { step: TAP_STEPS, button: 'jump', down: false },
  ]);
  await waitForTick(page, tickAfterStep(base, TAP_STEPS));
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
    jumpStep: jump ? stepBeforeTick(base, phaseStartTick(jump)) : null,
    apex,
    expectedApex,
    fullApex,
    pass:
      jump !== undefined &&
      phaseStartTick(jump) === tickAfterStep(base, 0) &&
      Math.abs(apex - expectedApex) <= apexHiddenBetweenSamples(start.tuning) &&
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
  const { leaveStep, landStep } = await timeLedgeWalkThenReload(page);
  const pressStep = leaveStep + coyoteSteps;

  await startTracking(page);
  const base = await scriptInput(page, [
    { step: 0, button: 'right', down: true },
    { step: pressStep, button: 'jump', down: true },
    { step: pressStep + 30, button: 'jump', down: false },
    { step: pressStep + 30, button: 'right', down: false },
  ]);
  await waitForTick(page, tickAfterStep(base, pressStep + 3));
  const screenshot = await shoot(page, outDir, 'coyote');
  await waitForLandingAfter(page, tickAfterStep(base, pressStep));
  const samples = await stopTracking(page);

  const jumped = samples.findIndex((s) => isAirborneVia(s, 'jump'));
  const beforeJump = samples.slice(0, Math.max(jumped, 0));
  const offLedge = beforeJump.findLast((s) => isAirborneVia(s, 'ledge'));
  const leaveTick = offLedge ? phaseStartTick(offLedge) : null;
  const jumpTick = jumped >= 0 ? phaseStartTick(samples[jumped]) : null;
  const stepsFromLedgeToJump = leaveTick !== null && jumpTick !== null ? jumpTick - leaveTick : null;
  const landedFirst = beforeJump.some((s) => s.tick > leaveTick && s.mode.kind === 'grounded');

  await reloadPage(page);
  const late = await pressOneStepPastCoyote(page, pressStep + 1, landStep);
  return {
    screenshot,
    coyoteSteps,
    pressStep,
    originBeforeJump: offLedge?.mode.origin.via ?? null,
    stepsFromLedgeToJump,
    apexAboveLedge: apexOf(samples, world.spawn.y),
    ...late,
    pass:
      stepsFromLedgeToJump !== null &&
      !landedFirst &&
      stepsFromLedgeToJump >= 1 &&
      stepsFromLedgeToJump <= coyoteSteps &&
      late.lateStepsFromLedgeToPress === coyoteSteps + 1 &&
      !late.latePressJumpedBeforeLanding,
  };
}

async function pressOneStepPastCoyote(page, pressStep, landStep) {
  await startTracking(page);
  const base = await scriptInput(page, [
    { step: 0, button: 'right', down: true },
    { step: pressStep, button: 'jump', down: true },
    { step: landStep + 30, button: 'jump', down: false },
    { step: landStep + 30, button: 'right', down: false },
  ]);
  const landTick = tickAfterStep(base, landStep);
  await waitForTick(page, landTick + MAX_STEPS_PER_FRAME);
  const samples = await stopTracking(page);

  const pressed = samples.find((s) => isAirborneVia(s, 'ledge') && s.mode.bufferedJump !== null);
  const pressTick = pressed ? pressed.tick - pressed.mode.bufferedJump : null;
  return {
    lateStepsFromLedgeToPress: pressed ? pressTick - phaseStartTick(pressed) : null,
    latePressJumpedBeforeLanding: samples.some(
      (s) => isAirborneVia(s, 'jump') && phaseStartTick(s) < landTick,
    ),
  };
}

async function buffer({ page }, { outDir }) {
  const { tuning, world } = await getState(page);
  const bufferSteps = msToSteps(tuning.jumpBufferMs);
  const { landStep } = await timeLedgeWalkThenReload(page);
  const pressStep = landStep - bufferSteps;

  await startTracking(page);
  const base = await scriptInput(page, [
    { step: 0, button: 'right', down: true },
    { step: pressStep, button: 'jump', down: true },
    { step: landStep + 30, button: 'jump', down: false },
    { step: landStep + 30, button: 'right', down: false },
  ]);
  await waitForTick(page, tickAfterStep(base, landStep + 3));
  const screenshot = await shoot(page, outDir, 'buffer');
  await waitForLandingAfter(page, tickAfterStep(base, landStep));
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
  const jumpTick = jumped >= 0 ? phaseStartTick(samples[jumped]) : null;
  const stoodFirst = beforeJump.some((s) => s.tick > pressTick && s.mode.kind === 'grounded');

  await reloadPage(page);
  const early = await pressOneStepBeforeBuffer(page, bufferSteps);
  return {
    screenshot,
    bufferSteps,
    pressStep,
    stepsFromPressToJump: pressTick !== null && jumpTick !== null ? jumpTick - pressTick : null,
    stepsFromLandingToJump: landTick !== null && jumpTick !== null ? jumpTick - landTick : null,
    ...early,
    pass:
      pressTick !== null &&
      jumpTick !== null &&
      !stoodFirst &&
      jumpTick === landTick &&
      jumpTick - pressTick >= 1 &&
      jumpTick - pressTick <= bufferSteps &&
      early.earlyStepsFromPressToLanding === bufferSteps + 1 &&
      !early.earlyPressJumpedOnLanding,
  };
}

async function pressOneStepBeforeBuffer(page, bufferSteps) {
  const { tuning, world } = await getState(page);
  const hop = [
    { step: 0, button: 'jump', down: true },
    { step: TAP_STEPS, button: 'jump', down: false },
  ];

  await startTracking(page);
  const timingBase = await scriptInput(page, hop);
  await waitForLandingAfter(page, tickAfterStep(timingBase, TAP_STEPS));
  const lastInAir = (await stopTracking(page)).findLast((s) => isAirborneVia(s, 'jump'));
  if (!lastInAir) throw new Error('no sample of the timing hop');
  const landStep = stepBeforeTick(
    timingBase,
    lastInAir.tick + stepsToLand(lastInAir, world.spawn.y, tuning),
  );
  const pressStep = landStep - bufferSteps - 1;

  await startTracking(page);
  const base = await scriptInput(page, [
    ...hop,
    { step: pressStep, button: 'jump', down: true },
    { step: landStep + 30, button: 'jump', down: false },
  ]);
  const landTick = tickAfterStep(base, landStep);
  await waitForTick(page, landTick + MAX_STEPS_PER_FRAME);
  const samples = await stopTracking(page);

  const pressed = samples.find((s) => isAirborneVia(s, 'jump') && s.mode.bufferedJump !== null);
  const pressTick = pressed ? pressed.tick - pressed.mode.bufferedJump : null;
  return {
    earlyPressStep: pressStep,
    earlyStepsFromPressToLanding: pressed ? landTick - pressTick : null,
    earlyPressJumpedOnLanding: samples.some(
      (s) => isAirborneVia(s, 'jump') && phaseStartTick(s) >= landTick,
    ),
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

function climbPolicyInPage({ topLedge, maxSteps }) {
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
  await page.evaluate(climbPolicyInPage, { topLedge, maxSteps: MAX_STEPS });
  await waitFor(page, () => window.__climbPolicy.phase === 'done' || window.__climbPolicy.gaveUp);
  const samples = await stopTracking(page);
  const screenshot = await shoot(page, outDir, 'wall-climb');
  const { player } = await getState(page);

  const wallJumps = new Set(samples.filter((s) => isAirborneVia(s, 'wallJump')).map(phaseStartTick));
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

/**
 * macOS sends no keyup for a key let go while Cmd is down, as in Cmd+Shift+4 mid-run. The harness plays that chord and
 * leaves out the keyup, so Umbo must stop by the time Cmd lifts, then answer the next key.
 */
async function cmdRelease({ page }, { outDir }) {
  await page.keyboard.down('KeyD');
  await waitFor(page, () => window.__climb.getState().player.vel.x > 0);
  await page.keyboard.down('Meta');
  await page.keyboard.up('Meta');
  const lifted = await getState(page);
  await waitForTick(page, lifted.tick + STEP_HZ);
  const after = await getState(page);
  const screenshot = await shoot(page, outDir, 'cmd-release');
  const travelled = after.player.pos.x - lifted.player.pos.x;
  // The keyup macOS kept back would let go of D here. Cmd has already let go of it, so this one changes nothing.
  await page.keyboard.up('KeyD');
  await page.keyboard.down('KeyA');
  await waitFor(page, () => window.__climb.getState().player.vel.x < 0);
  await page.keyboard.up('KeyA');
  return { screenshot, travelled, velocityXAfter: after.player.vel.x, pass: travelled < 1 && after.player.vel.x === 0 };
}

/** How far Umbo walks in the quarter second after the pause menu closes, with no keydown sent after it closed. */
async function walkAfterResume(page) {
  const resumed = await getState(page);
  await waitForTick(page, resumed.tick + STEP_HZ / 4);
  return (await getState(page)).player.pos.x - resumed.player.pos.x;
}

/** A direction still down walks on after Resume, whether it went down before the pause or while the menu was open. */
async function holdThroughPause({ page }, { outDir }) {
  const app = (kind) => waitFor(page, (wanted) => window.__climb.getState().app === wanted, kind);
  const pauseAndResume = async (whilePaused) => {
    await page.keyboard.press('Escape');
    await app('paused');
    await whilePaused();
    await page.keyboard.press('Escape');
    await app('playing');
  };
  await page.keyboard.down('KeyD');
  await waitFor(page, () => window.__climb.getState().player.vel.x > 0);
  await pauseAndResume(async () => {});
  const heldBefore = await walkAfterResume(page);
  await page.keyboard.up('KeyD');
  await pauseAndResume(() => page.keyboard.down('KeyA'));
  const pressedInMenu = await walkAfterResume(page);
  const screenshot = await shoot(page, outDir, 'hold-through-pause');
  await page.keyboard.up('KeyA');
  return { screenshot, heldBefore, pressedInMenu, pass: heldBefore > 0.5 && pressedInMenu < -0.25 };
}

/**
 * Records X held into the pause menu, let go and tapped there, then a resume, and passes when the replay holds no frame
 * a key cannot make: one dash press, and none on the first step after the pause.
 */
async function pauseDash({ page }, { outDir }) {
  const clickPanel = (label) =>
    page.evaluate((text) => [...document.querySelectorAll('.lil-gui button')].find((b) => b.textContent === text).click(), label);
  const app = (kind) => waitFor(page, (wanted) => window.__climb.getState().app === wanted, kind);
  await page.goto(`${new URL(page.url()).origin}/${devQuery('debug&play')}`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await clickPanel('Record');
  await page.keyboard.down('KeyX');
  await waitForTick(page, (await getState(page)).tick + 12);
  await page.keyboard.press('Escape');
  await app('paused');
  await page.keyboard.up('KeyX');
  await page.keyboard.press('KeyX');
  await page.keyboard.press('Escape');
  await app('playing');
  await waitForTick(page, (await getState(page)).tick + 12);
  await clickPanel('Stop');
  const screenshot = await shoot(page, outDir, 'pause-dash');
  const rows = JSON.parse(await page.evaluate(() => window.__climb.lastReplay())).frames;
  const frames = rows.flatMap(([steps, , , , held, pressed]) => Array.from({ length: steps }, () => [held === 1, pressed === 1]));
  const unpressable = frames.findIndex(([held, pressed], i) => {
    const wasHeld = frames[i - 1]?.[0] ?? false;
    return (pressed && (wasHeld || !held)) || (held && !wasHeld && !pressed);
  });
  const dashPresses = frames.filter(([, pressed]) => pressed).length;
  return { screenshot, dashRows: rows.map((r) => [r[0], r[4], r[5]]), unpressable, dashPresses, pass: unpressable === -1 && dashPresses === 1 };
}

/** A right click or a two-finger trackpad tap on the game opens no native menu, which would take the keyup of a held key. */
async function contextMenu({ page }) {
  const box = await page.locator('canvas').first().boundingBox();
  const opened = page.evaluate(
    () => new Promise((resolve) => window.addEventListener('contextmenu', (event) => resolve(!event.defaultPrevented), { once: true })),
  );
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  const nativeMenu = await opened;
  return { nativeMenu, pass: !nativeMenu };
}

const SPACE = { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 };

function recordSpaceEvents(page) {
  return page.evaluate(() => {
    window.__climbSpaceEvents = [];
    for (const type of ['keydown', 'keyup']) {
      window.addEventListener(type, (event) => {
        if (event.code !== 'Space') return;
        window.__climbSpaceEvents.push({
          type,
          trusted: event.isTrusted,
          stampMs: event.timeStamp,
          heardMs: performance.now(),
        });
      });
    }
  });
}

async function tapTiming({ page, cdp }, { outDir }) {
  const TAP_MS = 30;
  const LEAD_MS = 20;
  const start = await getState(page);
  await recordSpaceEvents(page);
  await startTracking(page);

  const downAtSeconds = (Date.now() + LEAD_MS) / 1000;
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', timestamp: downAtSeconds, ...SPACE });
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    timestamp: downAtSeconds + TAP_MS / 1000,
    ...SPACE,
  });
  await waitForTick(page, start.tick + msToSteps(LEAD_MS + TAP_MS) + 2 * MAX_STEPS_PER_FRAME);
  const screenshot = await shoot(page, outDir, 'tap-timing');
  await waitForMode(page, 'grounded');
  const samples = await stopTracking(page);
  const events = await page.evaluate(() => window.__climbSpaceEvents);

  const down = events.find((e) => e.type === 'keydown');
  const up = events.find((e) => e.type === 'keyup');
  if (!down || !up) return { screenshot, events, pass: false };

  const stampGapMs = up.stampMs - down.stampMs;
  const stepsInGap = stampGapMs / (STEP_SECONDS * 1000);
  const heldStepsByStamps = [...new Set([Math.floor(stepsInGap), Math.ceil(stepsInGap)])];
  const expectedApexes = heldStepsByStamps.map((steps) => riseWhenHeldFor(steps, start.tuning));
  const apex = apexOf(samples, start.player.pos.y);
  const tolerance = apexHiddenBetweenSamples(start.tuning);
  const lagMs = [down, up].map((e) => e.heardMs - e.stampMs);
  const measured = {
    screenshot,
    trusted: down.trusted && up.trusted,
    stampGapMs,
    lagMs,
    heldStepsByStamps,
    expectedApexes,
    oneStepApex: riseWhenHeldFor(1, start.tuning),
    apex,
  };
  if (Math.max(...lagMs) > 0) {
    return {
      ...measured,
      inconclusive: true,
      reason: 'the page heard an event after its time, so the step for that time may already have run',
      pass: false,
    };
  }
  return {
    ...measured,
    pass:
      measured.trusted &&
      Math.abs(stampGapMs - TAP_MS) < 0.5 &&
      expectedApexes.some((expected) => Math.abs(apex - expected) <= tolerance),
  };
}

export function mulberry32(seed) {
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
  'cmd-release': cmdRelease,
  'hold-through-pause': holdThroughPause,
  'pause-dash': pauseDash,
  'context-menu': contextMenu,
  'tap-timing': tapTiming,
  run: inTestRoom(run),
  'full-jump': fullJump,
  'short-jump': shortJump,
  coyote: inTestRoom(coyote),
  buffer: inTestRoom(buffer),
  'wall-slide': inTestRoom(wallSlide),
  'wall-climb': inTestRoom(wallClimb),
  fuzz,
  tour: inTestRoom(tour),
};
