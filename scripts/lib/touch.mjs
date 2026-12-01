import { devQuery } from './browser.mjs';
import {
  apexHiddenBetweenSamples,
  apexOf,
  getState,
  mulberry32,
  rise,
  riseWhenHeldFor,
  shoot,
  startTracking,
  stopTracking,
  waitFor,
  waitForMode,
} from './movement.mjs';

const CONTROLS = ['stick', 'jump'];
const controlSelector = (name) => (name === 'stick' ? '[data-stick]' : `[data-button="${name}"]`);

export async function rectOf(page, name, selector = controlSelector(name)) {
  return page.evaluate((query) => {
    const el = document.querySelector(query);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }, selector);
}

async function centreOf(page, button) {
  const r = await rectOf(page, button);
  return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
}

const STICK_PUSH_RATIO = 0.4;

export async function stickPoints(page) {
  const r = await rectOf(page, 'stick');
  const land = { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  const push = r.height * STICK_PUSH_RATIO;
  return { land, left: { x: land.x - push, y: land.y }, right: { x: land.x + push, y: land.y }, region: r };
}

async function dragStick(rig, id, stick, to) {
  if (!rig.has(id)) await rig.down(id, stick.land);
  await rig.move(id, stick[to]);
}

function createCdpRig(cdp) {
  const points = new Map();
  const send = (type, timestamp) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: [...points].map(([id, p]) => ({ id, x: p.x, y: p.y })),
      ...(timestamp === undefined ? {} : { timestamp }),
    });
  return {
    async down(id, p, timestamp) {
      points.set(id, p);
      await send('touchStart', timestamp);
    },
    async move(id, p) {
      points.set(id, p);
      await send('touchMove');
    },
    async up(id, timestamp) {
      const ended = points.get(id);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [...points].filter(([k]) => k === id).map(([k, p]) => ({ id: k, x: p.x, y: p.y })),
        ...(timestamp === undefined ? {} : { timestamp }),
      });
      points.delete(id);
      return ended;
    },
    has: (id) => points.has(id),
    async upAll() {
      // Chromium rejects a touchEnd with no touch down.
      if (points.size === 0) return;
      points.clear();
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
  };
}

/** WebKit has no CDP. This sends the pointer events a touch makes from inside the page. Synthetic pointers cannot be captured, so capture is stubbed out. */
function createPointerRig(page) {
  const points = new Map();
  const fire = (type, id, p) =>
    page.evaluate(
      ({ type, id, p }) => {
        const zone = document.querySelector('.touch-controls');
        zone.setPointerCapture = () => {};
        const target = type === 'pointerdown' ? document.elementFromPoint(p.x, p.y) : zone;
        target?.dispatchEvent(
          new PointerEvent(type, {
            pointerId: id,
            pointerType: 'touch',
            isPrimary: id === 1,
            clientX: p.x,
            clientY: p.y,
            bubbles: true,
            cancelable: true,
          }),
        );
      },
      { type, id, p },
    );
  return {
    async down(id, p) {
      points.set(id, p);
      await fire('pointerdown', id, p);
    },
    async move(id, p) {
      points.set(id, p);
      await fire('pointermove', id, p);
    },
    async up(id) {
      const ended = points.get(id);
      await fire('pointerup', id, ended);
      points.delete(id);
      return ended;
    },
    has: (id) => points.has(id),
    async upAll() {
      for (const id of [...points.keys()]) await this.up(id);
    },
  };
}

export const createRig = (session) => (session.cdp ? createCdpRig(session.cdp) : createPointerRig(session.page));

const SHAFT_START = { x: 7.3, y: 126 };
const TOP_PLATFORM_X = 14;
const SHAFT_TOP = 169;
/** 40 s of game time, counted in steps so a slow host gets as long as a fast one. */
const CLIMB_STEPS = 40 * 120;

async function placeAt(page, spawn) {
  const { tuning } = await getState(page);
  await page.evaluate(
    ({ tuning, spawn }) => window.__climb.loadReplay(JSON.stringify({ tuning, spawn, frames: [] })),
    { tuning, spawn },
  );
  await page.waitForFunction(
    () => window.__climb.getState().replay.mode === 'live' && window.__climb.getState().player.mode.kind === 'grounded',
    undefined,
    { polling: 'raf' },
  );
}

const THUMB_MOVE = 1;
const THUMB_JUMP = 2;


const openSkySpawn = async (page) => ({ x: TOP_PLATFORM_X, y: (await getState(page)).world.height });

async function layout(session, { outDir }) {
  const { page } = session;
  await page.waitForTimeout(500);
  const rects = Object.fromEntries(await Promise.all(CONTROLS.map(async (b) => [b, await rectOf(page, b)])));
  const dash = await page.evaluate(() => document.querySelector('[data-button="dash"]')?.getBoundingClientRect().width > 0);
  const screenshot = await shoot(page, outDir, 'touch-layout');
  const { innerWidth, innerHeight } = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
  }));
  const s = rects.stick;
  const j = rects.jump;
  const meter = await rectOf(page, null, '#meter');
  const overlapsMeter = CONTROLS.some(
    (b) => rects[b].left < meter.right && rects[b].right > meter.left && rects[b].top < meter.bottom && rects[b].bottom > meter.top,
  );
  const aboveFade = await page.evaluate(() => {
    const z = (el) => Number(getComputedStyle(el).zIndex) || 0;
    return z(document.querySelector('.touch-controls')) > z(document.querySelector('#fade'));
  });
  const visible = CONTROLS.every((b) => rects[b] && rects[b].width > 0);
  const centreX = (rect) => (rect.left + rect.right) / 2;
  const bottomLeft = centreX(s) < innerWidth / 2 && s.right < j.left && s.top > innerHeight / 2;
  const bottomRight = centreX(j) > innerWidth / 2 && j.top > innerHeight / 2;
  return {
    screenshot,
    rects,
    dash,
    meter,
    overlapsMeter,
    aboveFade,
    pass: visible && !overlapsMeter && aboveFade && bottomLeft && bottomRight && !dash && j.left - s.right >= MIN_JUMP_GAP_PX - 0.5,
  };
}

async function desktopNoTouch(session, { outDir }) {
  const { page } = session;
  await page.waitForTimeout(500);
  const shown = await page.evaluate(
    () => [...document.querySelectorAll('[data-button], [data-stick]')].filter((el) => el.getBoundingClientRect().width > 0).length,
  );
  const screenshot = await shoot(page, outDir, 'desktop-no-touch');
  return { screenshot, buttonsShown: shown, pass: shown === 0 };
}

async function setUpJump(session) {
  const { page } = session;
  const rig = createRig(session);
  const stick = await stickPoints(page);
  const jump = await centreOf(page, 'jump');
  await placeAt(page, await openSkySpawn(page));
  const start = await getState(page);
  await startTracking(page);
  return { page, rig, stick, jump, start };
}

async function listenForTaps(page) {
  await page.evaluate(() => {
    window.__tapEvents = [];
    for (const type of ['pointerdown', 'pointerup']) {
      window.addEventListener(
        type,
        (e) => {
          if (e.clientX > innerWidth / 2) window.__tapEvents.push({ type, stampMs: e.timeStamp, heardMs: performance.now() });
        },
        true,
      );
    }
  });
}

async function readTaps(page) {
  const events = await page.evaluate(() => window.__tapEvents);
  const down = events.find((e) => e.type === 'pointerdown');
  const up = events.find((e) => e.type === 'pointerup');
  if (!down || !up) return { ok: false, events };
  const lagMs = [down, up].map((e) => e.heardMs - e.stampMs);
  return { ok: true, down, up, lagMs, lateByMs: Math.max(...lagMs) };
}

async function shortJump(session, { outDir }) {
  const TAP_MS = 30;
  const LEAD_MS = 150;
  const { page, rig, stick, jump, start } = await setUpJump(session);
  await listenForTaps(page);
  await dragStick(rig, THUMB_MOVE, stick, 'right');
  const downAtSeconds = (Date.now() + LEAD_MS) / 1000;
  await rig.down(THUMB_JUMP, jump, downAtSeconds);
  await rig.up(THUMB_JUMP, downAtSeconds + TAP_MS / 1000);
  await waitFor(page, () => window.__climb.getState().player.mode.kind === 'airborne');
  const screenshot = await shoot(page, outDir, 'touch-short-jump');
  await waitForMode(page, 'grounded');
  const samples = await stopTracking(page);
  await rig.up(THUMB_MOVE);

  const taps = await readTaps(page);
  if (!taps.ok) return { screenshot, events: taps.events, pass: false };
  const { down, up, lagMs, lateByMs } = taps;
  if (lateByMs > 0) {
    return { screenshot, inconclusive: true, leadMs: LEAD_MS, lateByMs, lagMs, pass: false };
  }
  const stampGapMs = up.stampMs - down.stampMs;
  const stepsInGap = (stampGapMs / 1000) * 120;
  const heldSteps = [...new Set([Math.floor(stepsInGap), Math.ceil(stepsInGap)])];
  const expectedApexes = heldSteps.map((steps) => riseWhenHeldFor(steps, start.tuning));
  const apex = apexOf(samples, start.player.pos.y);
  const fullApex = rise(start.tuning.jumpVelocity, start.tuning);
  return {
    screenshot,
    stampGapMs,
    leadMs: LEAD_MS,
    lagMs,
    heldSteps,
    expectedApexes,
    apex,
    fullApex,
    pass:
      apex < fullApex / 2 &&
      expectedApexes.some((expected) => Math.abs(apex - expected) <= apexHiddenBetweenSamples(start.tuning)),
  };
}

async function fullJump(session, { outDir }) {
  const { page, rig, stick, jump, start } = await setUpJump(session);
  await dragStick(rig, THUMB_MOVE, stick, 'right');
  await rig.down(THUMB_JUMP, jump);
  await waitForMode(page, 'airborne');
  const screenshot = await shoot(page, outDir, 'touch-full-jump');
  await waitFor(page, () => {
    const { mode, vel } = window.__climb.getState().player;
    return mode.kind !== 'airborne' || vel.y <= 0;
  });
  await rig.up(THUMB_JUMP);
  await waitForMode(page, 'grounded');
  await rig.up(THUMB_MOVE);
  const apex = apexOf(await stopTracking(page), start.player.pos.y);
  const expectedApex = rise(start.tuning.jumpVelocity, start.tuning);
  return {
    screenshot,
    apex,
    expectedApex,
    pass: Math.abs(apex - expectedApex) <= apexHiddenBetweenSamples(start.tuning),
  };
}

async function slide(session, { outDir }) {
  const { page } = session;
  const rig = createRig(session);
  const stick = await stickPoints(page);
  await placeAt(page, await openSkySpawn(page));
  await dragStick(rig, THUMB_MOVE, stick, 'left');
  await waitFor(page, () => window.__climb.getState().player.vel.x < -1);
  const goingLeft = (await getState(page)).player.vel.x;
  const crossedAtTick = (await getState(page)).tick;
  const STEPS = 10;
  for (let i = 1; i <= STEPS; i++) {
    await rig.move(THUMB_MOVE, { x: stick.left.x + ((stick.right.x - stick.left.x) * i) / STEPS, y: stick.land.y });
  }
  await waitFor(page, () => window.__climb.getState().player.vel.x > 1);
  const after = await getState(page);
  const screenshot = await shoot(page, outDir, 'touch-slide');
  const fingerDown = rig.has(THUMB_MOVE);
  await rig.up(THUMB_MOVE);
  return {
    screenshot,
    goingLeft,
    goingRight: after.player.vel.x,
    stepsToReverse: after.tick - crossedAtTick,
    fingerDown,
    pass: goingLeft < -1 && after.player.vel.x > 1 && fingerDown,
  };
}

const waitSteps = (page, steps) =>
  page.evaluate(
    (steps) =>
      new Promise((resolve) => {
        const start = window.__climb.getState().tick;
        const poll = () => (window.__climb.getState().tick - start >= steps ? resolve() : requestAnimationFrame(poll));
        poll();
      }),
    steps,
  );

/** The lowest and highest vel.x the player has on any step over the next `steps` steps. */
const speedRangeOver = (page, steps) =>
  page.evaluate(
    (steps) =>
      new Promise((resolve) => {
        const start = window.__climb.getState().tick;
        const range = { min: Infinity, max: -Infinity };
        const poll = () => {
          const { tick, player } = window.__climb.getState();
          range.min = Math.min(range.min, player.vel.x);
          range.max = Math.max(range.max, player.vel.x);
          if (tick - start >= steps) resolve(range);
          else requestAnimationFrame(poll);
        };
        poll();
      }),
    steps,
  );

const controlsActive = (page) =>
  page.evaluate(() => ({
    stick: document.querySelector('[data-stick]').classList.contains('active'),
    jump: document.querySelector('[data-button="jump"]').classList.contains('active'),
  }));

const nextFrames = (page, count = 2) =>
  page.evaluate(
    (count) =>
      new Promise((resolve) => {
        const tick = (left) => (left === 0 ? resolve() : requestAnimationFrame(() => tick(left - 1)));
        tick(count);
      }),
    count,
  );

const knobState = (page) =>
  page.evaluate(() => {
    const region = document.querySelector('[data-stick]');
    const base = region.querySelector('.touch-stick-base').getBoundingClientRect();
    const knob = region.querySelector('.touch-stick-knob').getBoundingClientRect();
    return {
      active: region.classList.contains('active'),
      baseCentreX: (base.left + base.right) / 2,
      knobCentreX: (knob.left + knob.right) / 2,
      baseRadius: base.width / 2,
    };
  });

const STEP_SECONDS = 1 / 120;
const RELEASE_SLACK_STEPS = 6;
const SPEED_EPSILON = 1e-3;
const OVERSHOOT_RADII = 2.5;

/** Resolves with the player's speed once it equals `direction` times the running `tuning.runSpeed`, or null after the timeout. */
async function reachRunSpeed(page, direction) {
  const reached = await page
    .waitForFunction(
      ({ direction, epsilon }) => {
        const { player, tuning } = window.__climb.getState();
        return Math.abs(player.vel.x - direction * tuning.runSpeed) < epsilon
          ? { vx: player.vel.x, runSpeed: tuning.runSpeed }
          : false;
      },
      { direction, epsilon: SPEED_EPSILON },
      { polling: 'raf', timeout: 2000 },
    )
    .catch(() => null);
  return reached ? reached.jsonValue() : null;
}

async function stopAfterLift(page, rig, id) {
  const before = await getState(page);
  await rig.up(id);
  const stopped = await page
    .waitForFunction(() => Math.abs(window.__climb.getState().player.vel.x) < 0.05, undefined, {
      polling: 'raf',
      timeout: 2000,
    })
    .then(() => getState(page))
    .catch(() => null);
  return { before, stopped };
}

async function stickDrag(session, { outDir }) {
  const { page } = session;
  const rig = createRig(session);
  const stick = await stickPoints(page);
  await placeAt(page, await openSkySpawn(page));
  const idle = await knobState(page);

  await rig.down(THUMB_MOVE, stick.land);
  const landed = await knobState(page);
  const vxAtLanding = (await getState(page)).player.vel.x;
  await rig.move(THUMB_MOVE, stick.right);
  const speedRight = await reachRunSpeed(page, 1);
  const right = await knobState(page);
  const screenshotRight = await shoot(page, outDir, 'touch-stick-right');
  const overshoot = (direction) => ({ x: stick.land.x + direction * OVERSHOOT_RADII * right.baseRadius, y: stick.land.y });
  await rig.move(THUMB_MOVE, overshoot(1));
  await nextFrames(page);
  const pulledRight = await knobState(page);

  await rig.move(THUMB_MOVE, stick.left);
  const speedLeft = await reachRunSpeed(page, -1);
  const left = await knobState(page);
  const screenshotLeft = await shoot(page, outDir, 'touch-stick-left');
  await rig.move(THUMB_MOVE, overshoot(-1));
  await nextFrames(page);
  const pulledLeft = await knobState(page);

  const { before, stopped } = await stopAfterLift(page, rig, THUMB_MOVE);
  const released = await knobState(page);
  const screenshotReleased = await shoot(page, outDir, 'touch-stick-released');

  const { tuning } = before;
  const stepsToStop = stopped ? stopped.tick - before.tick : null;
  const stopBound = Math.ceil(tuning.runSpeed / (tuning.runAcceleration * STEP_SECONDS)) + RELEASE_SLACK_STEPS;
  const atRunSpeed = (speed, direction) => speed !== null && Math.abs(speed.vx - direction * speed.runSpeed) < SPEED_EPSILON;
  const clampedTo = (pulled, direction) =>
    Math.abs(pulled.knobCentreX - pulled.baseCentreX - direction * pulled.baseRadius) <= 1;
  const movingAtLift = Math.abs(before.player.vel.x) > 0.9 * tuning.runSpeed;
  return {
    screenshots: [screenshotRight, screenshotLeft, screenshotReleased],
    idleActive: idle.active,
    vxAtLanding,
    speedRight,
    speedLeft,
    knobRight: right.knobCentreX - right.baseCentreX,
    knobLeft: left.knobCentreX - left.baseCentreX,
    knobPulledRight: pulledRight.knobCentreX - pulledRight.baseCentreX,
    knobPulledLeft: pulledLeft.knobCentreX - pulledLeft.baseCentreX,
    baseRadius: right.baseRadius,
    vxAtLift: before.player.vel.x,
    stepsToStop,
    stopBound,
    pass:
      !idle.active &&
      landed.active &&
      Math.abs(vxAtLanding) < 0.01 &&
      atRunSpeed(speedRight, 1) &&
      right.knobCentreX > right.baseCentreX &&
      atRunSpeed(speedLeft, -1) &&
      left.knobCentreX < left.baseCentreX &&
      clampedTo(pulledRight, 1) &&
      clampedTo(pulledLeft, -1) &&
      movingAtLift &&
      !released.active &&
      stopped !== null &&
      stepsToStop > 0 &&
      stepsToStop <= stopBound,
  };
}

const DEADZONE_PROBE_RATIO = 0.2;
const DEADZONE_STEPS = 60;
const peakOf = ({ min, max }) => Math.max(Math.abs(min), Math.abs(max));

async function stickDeadzone(session, { outDir }) {
  const { page } = session;
  const rig = createRig(session);
  const stick = await stickPoints(page);
  await placeAt(page, await openSkySpawn(page));
  await rig.down(THUMB_MOVE, stick.land);
  const { baseRadius } = await knobState(page);
  const probe = (sign) => ({ x: stick.land.x + sign * DEADZONE_PROBE_RATIO * baseRadius, y: stick.land.y });
  const offsetOf = (k) => k.knobCentreX - k.baseCentreX;

  await rig.move(THUMB_MOVE, probe(1));
  await nextFrames(page);
  const knobRight = offsetOf(await knobState(page));
  const peakRight = peakOf(await speedRangeOver(page, DEADZONE_STEPS));
  const screenshot = await shoot(page, outDir, 'touch-stick-deadzone');

  await rig.move(THUMB_MOVE, probe(-1));
  await nextFrames(page);
  const knobLeft = offsetOf(await knobState(page));
  const peakLeft = peakOf(await speedRangeOver(page, DEADZONE_STEPS));

  await rig.move(THUMB_MOVE, stick.right);
  const pastDeadzone = await reachRunSpeed(page, 1);
  await rig.up(THUMB_MOVE);
  const expectedKnob = DEADZONE_PROBE_RATIO * baseRadius;
  return {
    screenshot,
    baseRadius,
    knobRight,
    knobLeft,
    peakRight,
    peakLeft,
    pastDeadzone,
    pass:
      Math.abs(knobRight - expectedKnob) <= 1.5 &&
      Math.abs(knobLeft + expectedKnob) <= 1.5 &&
      peakRight === 0 &&
      peakLeft === 0 &&
      pastDeadzone !== null,
  };
}

const DRIFT_PX = [5, -5, 9, -9, 15, -15, 3];
const HYSTERESIS_BACK_RATIO = 0.4;
const DRIFT_STEPS = 30;

async function stickDrift(session, { outDir }) {
  const { page } = session;
  const rig = createRig(session);
  const stick = await stickPoints(page);
  await placeAt(page, await openSkySpawn(page));
  await rig.down(THUMB_MOVE, stick.land);
  const { baseRadius } = await knobState(page);

  let peakDrift = 0;
  for (const dx of DRIFT_PX) {
    await rig.move(THUMB_MOVE, { x: stick.land.x + dx, y: stick.land.y });
    await nextFrames(page);
    peakDrift = Math.max(peakDrift, peakOf(await speedRangeOver(page, DRIFT_STEPS)));
  }
  const screenshot = await shoot(page, outDir, 'touch-stick-drift');

  await rig.move(THUMB_MOVE, stick.left);
  const pastThreshold = await reachRunSpeed(page, -1);
  await rig.move(THUMB_MOVE, { x: stick.land.x - HYSTERESIS_BACK_RATIO * baseRadius, y: stick.land.y });
  await nextFrames(page);
  const heldBack = await speedRangeOver(page, DRIFT_STEPS);
  await rig.move(THUMB_MOVE, { x: stick.land.x + DRIFT_PX[2], y: stick.land.y });
  await nextFrames(page);
  const flipped = await speedRangeOver(page, DRIFT_STEPS);
  await rig.up(THUMB_MOVE);
  const runSpeed = pastThreshold?.runSpeed ?? 0;
  return {
    screenshot,
    baseRadius,
    peakDrift,
    pastThreshold,
    heldBack,
    flipped,
    pass:
      peakDrift === 0 &&
      pastThreshold !== null &&
      heldBack.max <= SPEED_EPSILON - runSpeed &&
      flipped.max < runSpeed / 2,
  };
}

const EDGE_LANDING_X = 18;
const EDGE_SCALES = [1, 1.5];

/** A thumb landing 2 px inside the stick region's left edge, 18 px from the screen's, then dragged to the screen edge, must still run left. */
async function stickEdge(session, { outDir }) {
  const { page } = session;
  const rig = createRig(session);
  const cases = [];
  let screenshot;
  for (const scale of EDGE_SCALES) {
    await page.evaluate((scale) => localStorage.setItem('climb.touch.v1', JSON.stringify({ scale, opacity: 0.6 })), scale);
    await page.reload();
    await page.waitForFunction(() => window.__climb !== undefined);
    await page.waitForTimeout(300);
    await placeAt(page, await openSkySpawn(page));
    const stick = await stickPoints(page);
    await rig.down(THUMB_MOVE, { x: EDGE_LANDING_X, y: stick.land.y });
    await rig.move(THUMB_MOVE, { x: 0, y: stick.land.y });
    const reached = await reachRunSpeed(page, -1);
    screenshot = await shoot(page, outDir, `touch-stick-edge-${scale}`);
    await rig.up(THUMB_MOVE);
    cases.push({ scale, regionLeft: stick.region.left, reached, pass: reached !== null });
  }
  await page.evaluate(() => localStorage.removeItem('climb.touch.v1'));
  return { screenshot, cases, pass: cases.every((c) => c.pass) };
}

const THUMB_SECOND = 3;
const SECOND_THUMB_STEPS = 60;

async function secondThumb(session, { outDir }) {
  const { page } = session;
  const rig = createRig(session);
  const stick = await stickPoints(page);
  await placeAt(page, await openSkySpawn(page));
  const offsetOf = (k) => k.knobCentreX - k.baseCentreX;

  await rig.down(THUMB_MOVE, stick.land);
  await rig.move(THUMB_MOVE, stick.left);
  const first = await reachRunSpeed(page, -1);
  const knobBefore = await knobState(page);
  await rig.down(THUMB_SECOND, stick.right);
  await rig.move(THUMB_SECOND, { x: stick.right.x + 8, y: stick.right.y });
  const range = await speedRangeOver(page, SECOND_THUMB_STEPS);
  const knobDuring = await knobState(page);
  const screenshot = await shoot(page, outDir, 'touch-second-thumb');

  const { stopped } = await stopAfterLift(page, rig, THUMB_MOVE);
  const inactive = !(await knobState(page)).active;
  await rig.move(THUMB_SECOND, stick.land);
  await rig.move(THUMB_SECOND, stick.left);
  const steerLeft = await reachRunSpeed(page, -1);
  await rig.move(THUMB_SECOND, stick.right);
  const steerRight = await reachRunSpeed(page, 1);
  await rig.up(THUMB_SECOND);
  const runSpeed = first?.runSpeed ?? 0;
  return {
    screenshot,
    first,
    speedRangeWhileSecondThumbDown: range,
    knobBefore: offsetOf(knobBefore),
    knobDuring: offsetOf(knobDuring),
    stoppedAfterFirstLift: stopped !== null,
    stickInactiveAfterFirstLift: inactive,
    steerRight,
    steerLeft,
    pass:
      first !== null &&
      range.max <= -runSpeed + SPEED_EPSILON &&
      range.min >= -runSpeed - SPEED_EPSILON &&
      Math.abs(offsetOf(knobDuring) - offsetOf(knobBefore)) <= 1 &&
      stopped !== null &&
      inactive &&
      steerRight !== null &&
      steerLeft !== null,
  };
}

async function stickJump(session, { outDir }) {
  const { page } = session;
  const rig = createRig(session);
  const stick = await stickPoints(page);
  const jump = await centreOf(page, 'jump');
  await placeAt(page, await openSkySpawn(page));
  await dragStick(rig, THUMB_MOVE, stick, 'left');
  await rig.down(THUMB_JUMP, jump);
  await waitFor(page, () => {
    const { mode, vel } = window.__climb.getState().player;
    return mode.kind === 'airborne' && vel.x < -1;
  });
  const both = (await getState(page)).player;
  const screenshot = await shoot(page, outDir, 'touch-stick-jump');
  await rig.up(THUMB_JUMP);
  await page.waitForTimeout(150);
  const afterJumpLift = (await getState(page)).player;
  await rig.up(THUMB_MOVE);
  await page.waitForTimeout(100);
  const active = (await knobState(page)).active;
  return {
    screenshot,
    airborneWhileRunning: { mode: both.mode.kind, vx: both.vel.x },
    vxAfterJumpLift: afterJumpLift.vel.x,
    stickActiveAfterLift: active,
    pass: both.mode.kind === 'airborne' && both.vel.x < -1 && afterJumpLift.vel.x < -1 && !active,
  };
}

async function wallClimb(session, { outDir }) {
  const { page } = session;
  const rig = createRig(session);
  const stick = await stickPoints(page);
  const centres = { jump: await centreOf(page, 'jump') };
  await placeAt(page, SHAFT_START);

  let direction = 0;
  const steer = async (next) => {
    if (next === direction) return;
    if (next === 0) await rig.up(THUMB_MOVE);
    else await dragStick(rig, THUMB_MOVE, stick, next < 0 ? 'left' : 'right');
    direction = next;
  };
  const setJump = async (down) => {
    if (down === rig.has(THUMB_JUMP)) return;
    if (down) await rig.down(THUMB_JUMP, centres.jump);
    else await rig.up(THUMB_JUMP);
  };

  const started = Date.now();
  const startTick = (await getState(page)).tick;
  let lastSide = -1;
  let wallJumps = 0;
  let wasSliding = false;
  let wasAirborne = false;
  let top = 0;
  let screenshot;
  await steer(1);
  for (;;) {
    const { player, tick } = await getState(page);
    if (tick - startTick > CLIMB_STEPS) break;
    top = Math.max(top, player.pos.y);
    if (player.pos.y >= SHAFT_TOP && player.mode.kind === 'grounded') break;
    const mode = player.mode;
    if (mode.kind === 'wallSlide') {
      lastSide = mode.side;
      await steer(mode.side);
      if (!wasSliding) wallJumps++;
      wasSliding = true;
      await setJump(false);
      await setJump(true);
    } else if (mode.kind === 'airborne') {
      wasSliding = false;
      await steer(-lastSide);
      if (mode.origin.via === 'wallJump' && player.vel.y <= 0) await setJump(false);
      if (mode.origin.via !== 'wallJump') await setJump(true);
    } else {
      wasSliding = false;
      if (wasAirborne) await setJump(false);
      await setJump(true);
    }
    wasAirborne = mode.kind !== 'grounded';
    if (!screenshot && player.pos.y > 150) screenshot = await shoot(page, outDir, 'touch-wall-climb');
  }
  await rig.upAll();
  const end = await getState(page);
  screenshot = await shoot(page, outDir, 'touch-wall-climb');
  return {
    screenshot,
    seconds: (Date.now() - started) / 1000,
    wallJumps,
    top,
    final: end.player.pos,
    mode: end.player.mode.kind,
    pass: end.player.pos.y >= SHAFT_TOP && end.player.mode.kind === 'grounded',
  };
}

const INSETS = { top: 47, left: 44, bottom: 34, right: 44 };

async function safeArea(session, { outDir }) {
  const { page, cdp } = session;
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: INSETS });
  await page.reload();
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(500);
  const { innerWidth, innerHeight } = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
  }));
  const rects = Object.fromEntries(await Promise.all(CONTROLS.map(async (b) => [b, await rectOf(page, b)])));
  const screenshot = await shoot(page, outDir, 'safe-area');
  const inside = CONTROLS.every((b) => {
    const r = rects[b];
    return (
      r.left >= INSETS.left &&
      r.right <= innerWidth - INSETS.right &&
      r.bottom <= innerHeight - INSETS.bottom &&
      r.top >= INSETS.top
    );
  });
  const meter = await rectOf(page, 'meter', '#meter');
  const meterClear =
    meter !== null && meter.top >= INSETS.top && meter.left >= INSETS.left && meter.right <= innerWidth - INSETS.right;
  return { screenshot, insets: INSETS, rects, meter, meterClear, innerWidth, innerHeight, pass: inside && meterClear };
}

/** A Jump hold stuck from the fuzz keeps a later tap at full height, so a clean tap is a short hop. */
const TAP_JUMP_MS = 30;
const TAP_LEAD_MS = 300;
const TAP_APEX_RATIO = 0.75;

async function fuzz(session, { outDir }) {
  const { page } = session;
  const rig = createRig(session);
  const stick = await stickPoints(page);
  const centres = { left: stick.left, right: stick.right, land: stick.land, jump: await centreOf(page, 'jump') };
  const targets = Object.keys(centres);
  const random = mulberry32(42);
  const pick = () => targets[Math.floor(random() * targets.length)];
  const ids = [THUMB_MOVE, THUMB_JUMP, 3];
  const end = Date.now() + 60_000;
  let events = 0;
  while (Date.now() < end) {
    const id = ids[Math.floor(random() * ids.length)];
    if (rig.has(id)) {
      if (random() < 0.5) await rig.move(id, centres[pick()]);
      else await rig.up(id);
    } else {
      const jitter = { x: (random() - 0.5) * 20, y: (random() - 0.5) * 20 };
      const c = centres[pick()];
      await rig.down(id, { x: c.x + jitter.x, y: c.y + jitter.y });
    }
    events++;
    await page.waitForTimeout(10 + random() * 90);
  }
  await rig.upAll();
  const stopped = await page
    .waitForFunction(() => Math.abs(window.__climb.getState().player.vel.x) < 0.05, undefined, { polling: 'raf', timeout: 5000 })
    .then(() => true, () => false);
  const activeAfter = await controlsActive(page);
  await placeAt(page, await openSkySpawn(page));
  const spawned = await getState(page);
  await waitSteps(page, 60);
  const settled = await getState(page);
  await listenForTaps(page);
  await startTracking(page);
  const downAtSeconds = (Date.now() + TAP_LEAD_MS) / 1000;
  await rig.down(THUMB_JUMP, centres.jump, downAtSeconds);
  await rig.up(THUMB_JUMP, downAtSeconds + TAP_JUMP_MS / 1000);
  await waitForMode(page, 'airborne');
  await waitForMode(page, 'grounded');
  const tapApex = apexOf(await stopTracking(page), spawned.player.pos.y);
  const taps = await readTaps(page);
  const fullApex = rise(spawned.tuning.jumpVelocity, spawned.tuning);
  const result = await page.evaluate(() => ({
    scale: window.visualViewport.scale,
    scrollX: window.scrollX,
    scrollY: window.scrollY,
  }));
  const screenshot = await shoot(page, outDir, 'touch-fuzz');
  const idle = await page.evaluate(() => window.__climb.getState().tick);
  await page.waitForTimeout(500);
  const idleAfter = await page.evaluate(() => window.__climb.getState().tick);
  const late = taps.ok && taps.lateByMs > 0;
  const independentOk =
    result.scale === 1 &&
    result.scrollX === 0 &&
    result.scrollY === 0 &&
    idleAfter > idle &&
    stopped &&
    !activeAfter.stick &&
    !activeAfter.jump &&
    settled.player.vel.x === 0 &&
    settled.player.pos.x === spawned.player.pos.x &&
    settled.player.mode.kind === 'grounded';
  return {
    screenshot,
    events,
    ...result,
    loopStillRunning: idleAfter > idle,
    stoppedAfterLift: stopped,
    activeAfterLift: activeAfter,
    vxAfter60Steps: settled.player.vel.x,
    modeAfter60Steps: settled.player.mode.kind,
    ...(taps.ok && { tapLagMs: taps.lagMs }),
    shortTapApex: tapApex,
    fullJumpApex: fullApex,
    ...(late && independentOk && { inconclusive: true, lateByMs: taps.lateByMs, leadMs: TAP_LEAD_MS }),
    pass: independentOk && taps.ok && !late && tapApex > 0 && tapApex < fullApex * TAP_APEX_RATIO,
  };
}

async function latency(session) {
  const { page } = session;
  const rig = createRig(session);
  const centres = { jump: await centreOf(page, 'jump') };
  const stick = await stickPoints(page);
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    window.__delivery = [];
    window.addEventListener('pointerdown', (e) => window.__delivery.push(performance.now() - e.timeStamp), true);
  });
  const random = mulberry32(7);
  for (let i = 0; i < 60; i++) {
    if (i % 2 === 0) {
      await rig.down(THUMB_JUMP, centres.jump);
      await page.waitForTimeout(20);
      await rig.up(THUMB_JUMP);
    } else {
      await rig.down(THUMB_MOVE, stick.land);
      await rig.move(THUMB_MOVE, stick[i % 4 === 1 ? 'right' : 'left']);
      await page.waitForTimeout(20);
      await rig.up(THUMB_MOVE);
    }
    await page.waitForTimeout(150 + random() * 100);
  }
  const { touchToStepMs, handlerToStepMs } = await page.evaluate(() => window.__climb.perf());
  const delivery = await page.evaluate(() => window.__delivery);
  const stats = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const q = (p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
    return { p50: q(50), p95: q(95), max: sorted.at(-1) };
  };
  const handlerToStep = stats(handlerToStepMs);
  return {
    samples: handlerToStepMs.length,
    touchToStepMs: stats(touchToStepMs),
    handlerToStepMs: handlerToStep,
    harnessDeliveryMs: stats(delivery),
    pass: handlerToStepMs.length >= 50 && handlerToStep.p95 <= 25,
  };
}


async function reachPlayer(page, predicate, timeoutMs = 600) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const state = await getState(page);
    if (predicate(state.player)) return true;
    await page.waitForTimeout(20);
  }
  return false;
}

async function edgeLanding(session, { outDir }) {
  const { page } = session;
  const rig = createRig(session);
  const rects = Object.fromEntries(await Promise.all(CONTROLS.map(async (b) => [b, await rectOf(page, b)])));
  const stick = await stickPoints(page);
  const zone = await rectOf(page, null, '.touch-controls');
  const mid = (r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
  await placeAt(page, await openSkySpawn(page));

  const aboveStick = { x: stick.land.x, y: stick.region.top - 8 };
  const stickInZone = aboveStick.y > zone.top;
  await rig.down(THUMB_MOVE, aboveStick);
  await rig.move(THUMB_MOVE, stick.land);
  await rig.move(THUMB_MOVE, stick.right);
  const slidOntoStick = await reachPlayer(page, (p) => p.vel.x > 1);
  await rig.up(THUMB_MOVE);

  await placeAt(page, await openSkySpawn(page));
  const aboveJump = { x: mid(rects.jump).x, y: rects.jump.top - 8 };
  const inZone = aboveJump.y > zone.top;
  await rig.down(THUMB_JUMP, aboveJump);
  await rig.move(THUMB_JUMP, mid(rects.jump));
  const slidOntoJump = await reachPlayer(page, (p) => p.mode.kind === 'airborne');
  await rig.up(THUMB_JUMP);
  await waitForMode(page, 'grounded');

  const aboveZone = { x: stick.land.x, y: zone.top - 20 };
  await rig.down(THUMB_MOVE, aboveZone);
  await rig.move(THUMB_MOVE, stick.land);
  await rig.move(THUMB_MOVE, stick.left);
  const stolen = await reachPlayer(page, (p) => p.vel.x < -1, 400);
  await rig.up(THUMB_MOVE);
  const screenshot = await shoot(page, outDir, 'touch-edge-landing');
  return {
    screenshot,
    zone,
    slidOntoStick,
    stickInZone,
    inZone,
    slidOntoJump,
    gameAreaTouchPressedControl: stolen,
    pass: slidOntoStick && stickInZone && inZone && slidOntoJump && !stolen,
  };
}

function hitsAtCentres() {
  const selectors = { stick: '[data-stick]', jump: '[data-button="jump"]' };
  return Object.fromEntries(
    Object.entries(selectors).map(([name, selector]) => {
      const r = document.querySelector(selector).getBoundingClientRect();
      const el = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      return [name, el?.closest(selectors.stick) ? 'stick' : el?.closest(selectors.jump) ? 'jump' : null];
    }),
  );
}

const SCALE_FIT_CASES = [
  { width: 412, height: 915, insets: 0 },
  { width: 412, height: 915, insets: 44 },
  { width: 320, height: 640, insets: 0 },
  { width: 320, height: 640, insets: 44 },
];
const MIN_JUMP_GAP_PX = 16;

async function scaleFit(session) {
  const { page, cdp } = session;
  await page.evaluate(() => localStorage.setItem('climb.touch.v1', JSON.stringify({ scale: 1.5, opacity: 0.6 })));
  const cases = [];
  for (const { width, height, insets } of SCALE_FIT_CASES) {
    await page.setViewportSize({ width, height });
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 0, left: insets, right: insets } });
    await page.reload();
    await page.waitForFunction(() => window.__climb !== undefined);
    await page.waitForTimeout(300);
    const rects = Object.fromEntries(await Promise.all(CONTROLS.map(async (b) => [b, await rectOf(page, b)])));
    const hits = await page.evaluate(hitsAtCentres);
    const gapPx = rects.jump.left - rects.stick.right;
    const inside = rects.stick.left >= insets && rects.jump.right <= width - insets;
    cases.push({
      width,
      insets,
      gapPx,
      hits,
      pass: gapPx >= MIN_JUMP_GAP_PX - 0.5 && inside && CONTROLS.every((b) => hits[b] === b),
    });
  }
  return { cases, pass: cases.every((c) => c.pass) };
}

async function panelClear(session, { outDir, port }) {
  const { page } = session;
  await page.goto(`http://localhost:${port}/${devQuery('debug')}`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(400);
  const measure = async () => ({
    hits: await page.evaluate(hitsAtCentres),
    ...(await page.evaluate(() => {
      const root = document.querySelector('.lil-gui.lil-root');
      const box = root.getBoundingClientRect();
      const zone = document.querySelector('.touch-controls').getBoundingClientRect();
      return {
        closed: root.classList.contains('lil-closed'),
        panelBottom: box.bottom,
        zoneTop: zone.top,
      };
    })),
  });
  const clear = (m) => CONTROLS.every((b) => m.hits[b] === b) && m.panelBottom <= m.zoneTop + 0.5;
  const collapsed = await measure();
  const collapsedShot = await shoot(page, outDir, 'touch-panel-collapsed');
  await page.locator('.lil-gui.lil-root > .lil-title').click();
  await page.waitForTimeout(300);
  const open = await measure();
  const openShot = await shoot(page, outDir, 'touch-panel-open');
  return {
    screenshots: [collapsedShot, openShot],
    collapsed,
    open,
    pass: collapsed.closed && clear(collapsed) && !open.closed && clear(open),
  };
}

export const touchScenarios = {
  'touch-edge-landing': edgeLanding,
  'touch-scale-fit': scaleFit,
  'touch-panel-clear': panelClear,
  'touch-layout': layout,
  'touch-desktop': desktopNoTouch,
  'touch-short-jump': shortJump,
  'touch-full-jump': fullJump,
  'touch-slide': slide,
  'touch-stick-drag': stickDrag,
  'touch-stick-deadzone': stickDeadzone,
  'touch-stick-drift': stickDrift,
  'touch-stick-edge': stickEdge,
  'touch-second-thumb': secondThumb,
  'touch-stick-jump': stickJump,
  'touch-wall-climb': wallClimb,
  'touch-safe-area': safeArea,
  'touch-fuzz': fuzz,
  'touch-latency': latency,
};
