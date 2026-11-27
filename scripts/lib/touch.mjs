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

const BUTTONS = ['left', 'right', 'jump'];

async function rectOf(page, button, selector = `[data-button="${button}"]`) {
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

function createRig(cdp) {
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
      points.clear();
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
  };
}

const SHAFT_START = { x: 7.3, y: 126 };
const TOP_PLATFORM_X = 14;
const SHAFT_TOP = 169;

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

function requireChromium(session) {
  if (!session.cdp) throw new Error('touch scenarios that send CDP touches need a Chromium device, use --device pixel-7');
}

const openSkySpawn = async (page) => ({ x: TOP_PLATFORM_X, y: (await getState(page)).world.height });

async function layout(session, { outDir }) {
  const { page } = session;
  await page.waitForTimeout(500);
  const rects = Object.fromEntries(await Promise.all(BUTTONS.map(async (b) => [b, await rectOf(page, b)])));
  const dash = await page.evaluate(() => document.querySelector('[data-button="dash"]') !== null);
  const screenshot = await shoot(page, outDir, 'touch-layout');
  const { innerWidth, innerHeight } = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
  }));
  const l = rects.left;
  const r = rects.right;
  const j = rects.jump;
  const meter = await rectOf(page, null, '#meter');
  const overlapsMeter = BUTTONS.some(
    (b) => rects[b].left < meter.right && rects[b].right > meter.left && rects[b].top < meter.bottom && rects[b].bottom > meter.top,
  );
  const aboveFade = await page.evaluate(() => {
    const z = (el) => Number(getComputedStyle(el).zIndex) || 0;
    return z(document.querySelector('.touch-controls')) > z(document.querySelector('#fade'));
  });
  const visible = BUTTONS.every((b) => rects[b] && rects[b].width > 0);
  const centreX = (rect) => (rect.left + rect.right) / 2;
  const bottomLeft = centreX(l) < innerWidth / 2 && centreX(r) < innerWidth / 2 && l.top > innerHeight / 2;
  const bottomRight = centreX(j) > innerWidth / 2 && j.top > innerHeight / 2;
  return {
    screenshot,
    rects,
    dash,
    meter,
    overlapsMeter,
    aboveFade,
    pass: visible && !overlapsMeter && aboveFade && bottomLeft && bottomRight && !dash && l.right <= r.left,
  };
}

async function desktopNoTouch(session, { outDir }) {
  const { page } = session;
  await page.waitForTimeout(500);
  const shown = await page.evaluate(
    () => [...document.querySelectorAll('[data-button]')].filter((el) => el.getBoundingClientRect().width > 0).length,
  );
  const screenshot = await shoot(page, outDir, 'desktop-no-touch');
  return { screenshot, buttonsShown: shown, pass: shown === 0 };
}

async function setUpJump(session) {
  requireChromium(session);
  const { page } = session;
  const rig = createRig(session.cdp);
  const right = await centreOf(page, 'right');
  const jump = await centreOf(page, 'jump');
  await placeAt(page, await openSkySpawn(page));
  const start = await getState(page);
  await startTracking(page);
  return { page, rig, right, jump, start };
}

async function shortJump(session, { outDir }) {
  const TAP_MS = 30;
  const LEAD_MS = 150;
  const { page, rig, right, jump, start } = await setUpJump(session);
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
  await rig.down(THUMB_MOVE, right);
  const downAtSeconds = (Date.now() + LEAD_MS) / 1000;
  await rig.down(THUMB_JUMP, jump, downAtSeconds);
  await rig.up(THUMB_JUMP, downAtSeconds + TAP_MS / 1000);
  await waitFor(page, () => window.__climb.getState().player.mode.kind === 'airborne');
  const screenshot = await shoot(page, outDir, 'touch-short-jump');
  await waitForMode(page, 'grounded');
  const samples = await stopTracking(page);
  await rig.up(THUMB_MOVE);

  const events = await page.evaluate(() => window.__tapEvents);
  const down = events.find((e) => e.type === 'pointerdown');
  const up = events.find((e) => e.type === 'pointerup');
  if (!down || !up) return { screenshot, events, pass: false };
  const lagMs = [down, up].map((e) => e.heardMs - e.stampMs);
  const lateByMs = Math.max(...lagMs);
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
  const { page, rig, right, jump, start } = await setUpJump(session);
  await rig.down(THUMB_MOVE, right);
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
  requireChromium(session);
  const { page } = session;
  const rig = createRig(session.cdp);
  const left = await centreOf(page, 'left');
  const right = await centreOf(page, 'right');
  await rig.down(THUMB_MOVE, left);
  await waitFor(page, () => window.__climb.getState().player.vel.x < -1);
  const goingLeft = (await getState(page)).player.vel.x;
  const crossedAtTick = (await getState(page)).tick;
  const STEPS = 10;
  for (let i = 1; i <= STEPS; i++) {
    await rig.move(THUMB_MOVE, { x: left.x + ((right.x - left.x) * i) / STEPS, y: left.y });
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

async function wallClimb(session, { outDir }) {
  requireChromium(session);
  const { page } = session;
  const rig = createRig(session.cdp);
  const centres = {
    left: await centreOf(page, 'left'),
    right: await centreOf(page, 'right'),
    jump: await centreOf(page, 'jump'),
  };
  await placeAt(page, SHAFT_START);

  let direction = 0;
  const steer = async (next) => {
    if (next === direction) return;
    const target = next === 0 ? null : centres[next < 0 ? 'left' : 'right'];
    if (target === null) await rig.up(THUMB_MOVE);
    else if (rig.has(THUMB_MOVE)) await rig.move(THUMB_MOVE, target);
    else await rig.down(THUMB_MOVE, target);
    direction = next;
  };
  const setJump = async (down) => {
    if (down === rig.has(THUMB_JUMP)) return;
    if (down) await rig.down(THUMB_JUMP, centres.jump);
    else await rig.up(THUMB_JUMP);
  };

  const started = Date.now();
  let lastSide = -1;
  let wallJumps = 0;
  let wasSliding = false;
  let wasAirborne = false;
  let top = 0;
  let screenshot;
  await steer(1);
  while (Date.now() - started < 40_000) {
    const { player } = await getState(page);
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
  requireChromium(session);
  const { page, cdp } = session;
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: INSETS });
  await page.reload();
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(500);
  const { innerWidth, innerHeight } = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
  }));
  const rects = Object.fromEntries(await Promise.all(BUTTONS.map(async (b) => [b, await rectOf(page, b)])));
  const screenshot = await shoot(page, outDir, 'safe-area');
  const inside = BUTTONS.every((b) => {
    const r = rects[b];
    return (
      r.left >= INSETS.left &&
      r.right <= innerWidth - INSETS.right &&
      r.bottom <= innerHeight - INSETS.bottom &&
      r.top >= INSETS.top
    );
  });
  return { screenshot, insets: INSETS, rects, innerWidth, innerHeight, pass: inside };
}

async function settings(session, { outDir, port }) {
  const { page } = session;
  const before = await rectOf(page, 'jump');
  await page.goto(`http://localhost:${port}/?debug`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.evaluate(() => {
    const folder = [...document.querySelectorAll('.lil-gui .lil-gui')].find(
      (el) => el.querySelector('.lil-title')?.textContent === 'Touch buttons',
    );
    const setNamed = (name, value) => {
      const row = [...folder.querySelectorAll('.lil-controller')].find(
        (el) => el.querySelector('.lil-name')?.textContent === name,
      );
      const input = row.querySelector('input');
      input.value = String(value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    setNamed('scale', 1.5);
    setNamed('opacity', 0.2);
  });
  await page.reload();
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(500);
  const after = await rectOf(page, 'jump');
  const opacity = await page.evaluate(() => getComputedStyle(document.querySelector('[data-button="jump"]')).opacity);
  const stored = await page.evaluate(() => localStorage.getItem('climb.touch.v1'));
  const screenshot = await shoot(page, outDir, 'touch-settings');
  return {
    screenshot,
    stored,
    jumpWidthBefore: before.width,
    jumpWidthAfter: after.width,
    opacity,
    pass: Math.abs(after.width / before.width - 1.5) < 0.02 && Math.abs(Number(opacity) - 0.2) < 0.01,
  };
}

async function fuzz(session, { outDir }) {
  requireChromium(session);
  const { page } = session;
  const rig = createRig(session.cdp);
  const centres = {
    left: await centreOf(page, 'left'),
    right: await centreOf(page, 'right'),
    jump: await centreOf(page, 'jump'),
  };
  const random = mulberry32(42);
  const pick = () => BUTTONS[Math.floor(random() * BUTTONS.length)];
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
  const result = await page.evaluate(() => ({
    scale: window.visualViewport.scale,
    scrollX: window.scrollX,
    scrollY: window.scrollY,
  }));
  const screenshot = await shoot(page, outDir, 'touch-fuzz');
  const idle = await page.evaluate(() => window.__climb.getState().tick);
  await page.waitForTimeout(500);
  const idleAfter = await page.evaluate(() => window.__climb.getState().tick);
  return {
    screenshot,
    events,
    ...result,
    loopStillRunning: idleAfter > idle,
    pass: result.scale === 1 && result.scrollX === 0 && result.scrollY === 0 && idleAfter > idle,
  };
}

async function latency(session) {
  requireChromium(session);
  const { page } = session;
  const rig = createRig(session.cdp);
  const centres = { jump: await centreOf(page, 'jump') };
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    window.__delivery = [];
    window.addEventListener('pointerdown', (e) => window.__delivery.push(performance.now() - e.timeStamp), true);
  });
  const random = mulberry32(7);
  for (let i = 0; i < 60; i++) {
    await rig.down(THUMB_JUMP, centres.jump);
    await page.waitForTimeout(20);
    await rig.up(THUMB_JUMP);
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
  requireChromium(session);
  const { page } = session;
  const rig = createRig(session.cdp);
  const rects = Object.fromEntries(await Promise.all(BUTTONS.map(async (b) => [b, await rectOf(page, b)])));
  const zone = await rectOf(page, null, '.touch-controls');
  const mid = (r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
  await placeAt(page, await openSkySpawn(page));

  const gap = { x: (rects.left.right + rects.right.left) / 2, y: mid(rects.left).y };
  await rig.down(THUMB_MOVE, gap);
  await rig.move(THUMB_MOVE, mid(rects.right));
  const slidOntoRight = await reachPlayer(page, (p) => p.vel.x > 1);
  await rig.up(THUMB_MOVE);

  await placeAt(page, await openSkySpawn(page));
  const aboveJump = { x: mid(rects.jump).x, y: rects.jump.top - 8 };
  const inZone = aboveJump.y > zone.top;
  await rig.down(THUMB_JUMP, aboveJump);
  await rig.move(THUMB_JUMP, mid(rects.jump));
  const slidOntoJump = await reachPlayer(page, (p) => p.mode.kind === 'airborne');
  await rig.up(THUMB_JUMP);
  await waitForMode(page, 'grounded');

  const aboveZone = { x: mid(rects.left).x, y: zone.top - 20 };
  await rig.down(THUMB_MOVE, aboveZone);
  await rig.move(THUMB_MOVE, mid(rects.left));
  const stolen = await reachPlayer(page, (p) => p.vel.x < -1, 400);
  await rig.up(THUMB_MOVE);
  const screenshot = await shoot(page, outDir, 'touch-edge-landing');
  return {
    screenshot,
    zone,
    slidOntoRight,
    inZone,
    slidOntoJump,
    gameAreaTouchPressedButton: stolen,
    pass: slidOntoRight && inZone && slidOntoJump && !stolen,
  };
}

const SCALE_FIT_CASES = [
  { width: 412, height: 915, insets: 0 },
  { width: 412, height: 915, insets: 44 },
  { width: 320, height: 640, insets: 0 },
  { width: 320, height: 640, insets: 44 },
];
const MIN_JUMP_GAP_PX = 16;

async function scaleFit(session) {
  requireChromium(session);
  const { page, cdp } = session;
  await page.evaluate(() => localStorage.setItem('climb.touch.v1', JSON.stringify({ scale: 1.5, opacity: 0.6 })));
  const cases = [];
  for (const { width, height, insets } of SCALE_FIT_CASES) {
    await page.setViewportSize({ width, height });
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 0, left: insets, right: insets } });
    await page.reload();
    await page.waitForFunction(() => window.__climb !== undefined);
    await page.waitForTimeout(300);
    const rects = Object.fromEntries(await Promise.all(BUTTONS.map(async (b) => [b, await rectOf(page, b)])));
    const hits = await page.evaluate(() =>
      Object.fromEntries(
        ['left', 'right', 'jump'].map((b) => {
          const r = document.querySelector(`[data-button="${b}"]`).getBoundingClientRect();
          const el = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
          return [b, el?.closest('[data-button]')?.dataset.button ?? null];
        }),
      ),
    );
    const gapPx = rects.jump.left - rects.right.right;
    const inside = rects.left.left >= insets && rects.jump.right <= width - insets;
    cases.push({
      width,
      insets,
      gapPx,
      hits,
      pass: gapPx >= MIN_JUMP_GAP_PX - 0.5 && inside && ['left', 'right', 'jump'].every((b) => hits[b] === b),
    });
  }
  return { cases, pass: cases.every((c) => c.pass) };
}

async function panelClear(session, { outDir, port }) {
  const { page } = session;
  await page.goto(`http://localhost:${port}/?debug`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(400);
  const measure = () =>
    page.evaluate(() => {
      const root = document.querySelector('.lil-gui.lil-root');
      const box = root.getBoundingClientRect();
      const zone = document.querySelector('.touch-controls').getBoundingClientRect();
      const hits = Object.fromEntries(
        ['left', 'right', 'jump'].map((b) => {
          const r = document.querySelector(`[data-button="${b}"]`).getBoundingClientRect();
          const el = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
          return [b, el?.closest('[data-button]')?.dataset.button ?? null];
        }),
      );
      return {
        closed: root.classList.contains('lil-closed'),
        panelBottom: box.bottom,
        zoneTop: zone.top,
        hits,
      };
    });
  const clear = (m) => ['left', 'right', 'jump'].every((b) => m.hits[b] === b) && m.panelBottom <= m.zoneTop + 0.5;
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
  'touch-wall-climb': wallClimb,
  'touch-safe-area': safeArea,
  'touch-settings': settings,
  'touch-fuzz': fuzz,
  'touch-latency': latency,
};
