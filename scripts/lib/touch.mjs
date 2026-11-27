import { apexOf, getState, mulberry32, rise, shoot, track } from './movement.mjs';

const BUTTONS = ['left', 'right', 'jump'];

async function rectOf(page, button) {
  return page.evaluate((name) => {
    const el = document.querySelector(`[data-button="${name}"]`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }, button);
}

async function centreOf(page, button) {
  const r = await rectOf(page, button);
  return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
}

/** Drives several touch points at once through CDP, one id per thumb. */
function createRig(cdp) {
  const points = new Map();
  const send = (type) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: [...points].map(([id, p]) => ({ id, x: p.x, y: p.y })),
    });
  return {
    async down(id, p) {
      points.set(id, p);
      await send('touchStart');
    },
    async move(id, p) {
      points.set(id, p);
      await send('touchMove');
    },
    async up(id) {
      const ended = points.get(id);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [...points].filter(([k]) => k === id).map(([k, p]) => ({ id: k, x: p.x, y: p.y })),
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

const SHAFT_START = { x: 8.5, y: 126 };
const TOP_PLATFORM_X = 14;
const SHAFT_TOP = 169;

/** Puts the player live at `spawn` with a zero-frame replay. */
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

const topPlatformSpawn = async (page) => ({ x: TOP_PLATFORM_X, y: (await getState(page)).world.height });

/** Holds Right and presses Jump for `holdMs` from the top platform, which has open sky above it, by touch or by keyboard. */
async function jumpFromTopPlatform(session, outDir, name, holdMs, input) {
  const { page } = session;
  const rig = input === 'touch' ? createRig(session.cdp) : null;
  const right = input === 'touch' ? await centreOf(page, 'right') : null;
  const jump = input === 'touch' ? await centreOf(page, 'jump') : null;
  await placeAt(page, await topPlatformSpawn(page));
  const start = await getState(page);
  const tracking = track(page, holdMs + 1500);
  if (rig) {
    await rig.down(THUMB_MOVE, right);
    await rig.down(THUMB_JUMP, jump);
  } else {
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('Space');
  }
  const pressedAt = Date.now();
  await page.waitForTimeout(Math.min(holdMs, 300));
  const screenshot = input === 'touch' ? await shoot(page, outDir, name) : null;
  await page.waitForTimeout(Math.max(0, holdMs - (Date.now() - pressedAt)));
  if (rig) await rig.up(THUMB_JUMP);
  else await page.keyboard.up('Space');
  const heldMs = Date.now() - pressedAt;
  await page.waitForTimeout(100);
  if (rig) await rig.up(THUMB_MOVE);
  else await page.keyboard.up('ArrowRight');
  const samples = await tracking;
  return { start, screenshot, heldMs, apex: apexOf(samples, start.player.pos.y) };
}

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
  const visible = BUTTONS.every((b) => rects[b] && rects[b].width > 0);
  const centreX = (rect) => (rect.left + rect.right) / 2;
  const bottomLeft = centreX(l) < innerWidth / 2 && centreX(r) < innerWidth / 2 && l.top > innerHeight / 2;
  const bottomRight = centreX(j) > innerWidth / 2 && j.top > innerHeight / 2;
  return {
    screenshot,
    rects,
    dash,
    pass: visible && bottomLeft && bottomRight && !dash && l.right <= r.left,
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

async function shortJump(session, { outDir }) {
  requireChromium(session);
  const { page } = session;
  const rig = createRig(session.cdp);
  const right = await centreOf(page, 'right');
  const jump = await centreOf(page, 'jump');
  const spawn = await topPlatformSpawn(page);
  await placeAt(page, spawn);
  const start = await getState(page);
  const tracking = track(page, 1500);
  await page.evaluate(() => {
    window.__tap = {};
    window.addEventListener('pointerdown', (e) => { if (e.clientX > innerWidth / 2) window.__tap.down = e.timeStamp; }, true);
    window.addEventListener('pointerup', (e) => { if (e.clientX > innerWidth / 2) window.__tap.up = e.timeStamp; }, true);
  });
  await rig.down(THUMB_MOVE, right);
  await rig.down(THUMB_JUMP, jump);
  await rig.up(THUMB_JUMP);
  const tapMs = await page.evaluate(() => window.__tap.up - window.__tap.down);
  await page.waitForTimeout(120);
  const screenshot = await shoot(page, outDir, 'touch-short-jump');
  await rig.up(THUMB_MOVE);
  const apex = apexOf(await tracking, start.player.pos.y);

  await placeAt(page, spawn);
  const keyboardTracking = track(page, 1500);
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('Space');
  await page.waitForTimeout(30);
  await page.keyboard.up('Space');
  await page.waitForTimeout(120);
  await page.keyboard.up('ArrowRight');
  const keyboardApex = apexOf(await keyboardTracking, start.player.pos.y);

  const fullApex = rise(start.tuning.jumpVelocity, start.tuning);
  return {
    screenshot,
    apex,
    tapMs,
    keyboardApex,
    fullApex,
    pass: apex > 0 && apex < fullApex / 2,
  };
}

async function fullJump(session, { outDir }) {
  const touch = await jumpFromTopPlatform(session, outDir, 'touch-full-jump', 600, 'touch');
  const keyboard = await jumpFromTopPlatform(session, outDir, 'unused', 600, 'keyboard');
  const expectedApex = rise(touch.start.tuning.jumpVelocity, touch.start.tuning);
  return {
    screenshot: touch.screenshot,
    heldMs: touch.heldMs,
    apex: touch.apex,
    keyboardApex: keyboard.apex,
    expectedApex,
    pass: Math.abs(touch.apex - keyboard.apex) <= 0.1,
  };
}

async function slide(session, { outDir }) {
  requireChromium(session);
  const { page } = session;
  const rig = createRig(session.cdp);
  const left = await centreOf(page, 'left');
  const right = await centreOf(page, 'right');
  await page.waitForTimeout(300);
  await rig.down(THUMB_MOVE, left);
  await page.waitForTimeout(250);
  const goingLeft = (await getState(page)).player.vel.x;
  const crossedAt = Date.now();
  const STEPS = 10;
  for (let i = 1; i <= STEPS; i++) {
    await rig.move(THUMB_MOVE, { x: left.x + ((right.x - left.x) * i) / STEPS, y: left.y });
  }
  await page.waitForFunction(() => window.__climb.getState().player.vel.x > 1, undefined, { polling: 'raf' });
  const reverseMs = Date.now() - crossedAt;
  const goingRight = (await getState(page)).player.vel.x;
  await page.waitForTimeout(150);
  const screenshot = await shoot(page, outDir, 'touch-slide');
  const fingerDown = rig.has(THUMB_MOVE);
  await rig.up(THUMB_MOVE);
  return {
    screenshot,
    goingRight,
    goingLeft,
    reverseMs,
    fingerDown,
    pass: goingLeft < -1 && goingRight > 1 && fingerDown,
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
  let top = 0;
  let screenshot;
  await steer(-1);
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
      await setJump(false);
      await setJump(true);
    }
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
    setNamed('size', 1.5);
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
  const { inputMs } = await page.evaluate(() => window.__climb.perf());
  const delivery = await page.evaluate(() => window.__delivery);
  const stats = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const q = (p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
    return { p50: q(50), p95: q(95), max: sorted.at(-1) };
  };
  const handlerToStep = stats(inputMs);
  return {
    samples: inputMs.length,
    handlerToStepMs: handlerToStep,
    harnessDeliveryMs: stats(delivery),
    pass: inputMs.length >= 50 && handlerToStep.p95 <= 25,
  };
}

export const touchScenarios = {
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
