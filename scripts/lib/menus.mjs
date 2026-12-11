import { join } from 'node:path';
import { HIDDEN_TAB_EMULATION } from './browser.mjs';
import { diffPngs } from './pixels.mjs';

const state = (page) => page.evaluate(() => window.__climb.getState());
const app = async (page) => (await state(page)).app;
const focusedLabel = (page) => page.evaluate(() => document.querySelector('#menu .focused')?.getAttribute('aria-label') ?? null);
const focusedId = (page) => page.evaluate(() => document.querySelector('#menu .focused')?.dataset.id ?? null);
const screenIds = (touch) => ({
  title: ['new-climb', 'settings'],
  newClimb: ['normal', 'gamer', 'back'],
  paused: ['resume', 'restart', 'settings', 'quit', ...(touch ? [] : ['change-keys'])],
  settings: ['music', 'sfx', 'quality-auto', 'quality-low', 'quality-high', ...(touch ? ['touch-size', 'touch-opacity'] : ['controls']), 'back'],
});

export async function shoot(page, outDir, name) {
  const path = join(outDir, `${name}.png`);
  await page.waitForTimeout(250);
  await page.screenshot({ path });
  return path;
}

export async function press(page, key, holdMs = 40) {
  await page.keyboard.down(key);
  await page.waitForTimeout(holdMs);
  await page.keyboard.up(key);
  await page.waitForTimeout(60);
}

/** Title, then Space on New Climb and a held Space on Normal, the press most likely to leak into a jump. */
export async function startFromTitle(page) {
  await press(page, 'Space');
  await press(page, 'Space', 250);
}

async function title(session, { outDir, device }) {
  const { page } = session;
  await page.waitForTimeout(1500);
  const before = await state(page);
  await page.waitForTimeout(1000);
  const after = await state(page);
  const screenshot = await shoot(page, outDir, `title-${device}`);
  const described = await page.evaluate(() => document.querySelectorAll('#menu .menu-note, #menu .menu-umbo').length);
  return {
    screenshot,
    app: after.app,
    ticks: [before.tick, after.tick],
    described,
    pass: after.app === 'title' && before.tick === 0 && after.tick === 0 && described === 0,
  };
}
title.title = true;

async function start(session, { outDir, device }) {
  const { page } = session;
  await page.waitForTimeout(800);
  await press(page, 'Space');
  const choosing = await app(page);
  const screenshot = await shoot(page, outDir, `new-climb-${device}`);
  const watch = page.evaluate(
    () =>
      new Promise((resolve) => {
        const spawnY = window.__climb.getState().world.spawn.y;
        let highest = 0;
        let airborne = false;
        const end = performance.now() + 1200;
        const frame = () => {
          const { player } = window.__climb.getState();
          highest = Math.max(highest, player.pos.y - spawnY);
          airborne ||= player.mode.kind !== 'grounded';
          if (performance.now() < end) requestAnimationFrame(frame);
          else resolve({ highest, airborne });
        };
        frame();
      }),
  );
  await press(page, 'Space', 250);
  const begun = await state(page);
  const flight = await watch;
  const later = await state(page);
  const stayed = flight.highest === 0 && !flight.airborne;
  return {
    screenshot,
    choosing,
    app: later.app,
    ticks: [begun.tick, later.tick],
    flight,
    pass: choosing === 'newClimb' && later.app === 'playing' && later.tick > begun.tick && stayed,
  };
}
start.title = true;

const captions = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('#menu .menu-card')].map((card) => {
      const word = card.querySelector('.menu-label');
      const [b, c] = [card.getBoundingClientRect(), word.getBoundingClientRect()];
      return {
        label: card.getAttribute('aria-label'),
        text: word.textContent,
        fontPx: parseFloat(getComputedStyle(word).fontSize),
        inside: c.width > 0 && c.left >= b.left && c.right <= b.right && c.top >= b.top && c.bottom <= b.bottom,
        onScreen: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight,
      };
    }),
  );

/** The mushroom death mark's opacity on the Gamer card after its fade, and whether Normal carries one. */
const deathMark = async (page) => {
  await page.waitForTimeout(300);
  return page.evaluate(() => {
    const mark = document.querySelector('#menu [data-id="gamer"] .menu-death');
    return { opacity: mark ? Number(getComputedStyle(mark).opacity) : null, onNormal: !!document.querySelector('#menu [data-id="normal"] .menu-death') };
  });
};

/** Clicks with the mouse on desktop and leaves it resting there, and taps on a phone, at the control's centre. */
async function pointAt(page, device, label) {
  const box = await page.locator(`#menu [aria-label="${label}"]`).boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  if (device !== 'desktop') return page.touchscreen.tap(x, y);
  await page.mouse.click(x, y);
}

const appIs = (page, want) =>
  page.waitForFunction((w) => window.__climb.getState().app === w, want, { timeout: 3000 }).catch(() => {});

async function modes(session, { outDir, device }) {
  const { page } = session;
  await page.waitForTimeout(800);
  const starts = [];
  const shots = [];
  let picker = null;
  let only = '';
  const opened = [];
  let hovered = 'Gamer';
  const marks = {};
  for (const [mode, label, how] of [
    ['normal', 'Normal', 'pointer'],
    ['gamer', 'Gamer', 'keyboard'],
    ['gamer', 'Gamer', 'pointer'],
    ['normal', 'Normal', 'keyboard'],
  ]) {
    await press(page, 'Space');
    await appIs(page, 'newClimb');
    opened.push(await focusedLabel(page));
    if (picker === null) {
      picker = { captions: await captions(page) };
      only = await page.evaluate(() => [...document.querySelectorAll('#menu button')].map((b) => b.dataset.id).join(','));
      shots.push(await shoot(page, outDir, `new-climb-normal-focused-${device}`));
      marks.rest = await deathMark(page);
      await press(page, 'ArrowRight');
      marks.focus = await deathMark(page);
      shots.push(await shoot(page, outDir, `new-climb-gamer-focused-${device}`));
      await press(page, 'ArrowLeft');
      if (device === 'desktop') {
        const box = await page.locator('#menu [aria-label="Gamer"]').boundingBox();
        await page.mouse.move(box.x + box.width / 2 - 3, box.y + box.height / 2);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        hovered = await focusedLabel(page);
        marks.hover = await deathMark(page);
        await press(page, 'ArrowLeft');
      }
    }
    if (how === 'pointer') await pointAt(page, device, label);
    else {
      if (mode === 'gamer') await press(page, 'ArrowRight');
      await press(page, 'Enter');
    }
    await appIs(page, 'playing');
    await page.waitForTimeout(300);
    const { app: screen, run } = await state(page);
    starts.push({ mode, how, app: screen, runMode: run.mode, step: run.step, pass: screen === 'playing' && run.mode === mode });
    await press(page, 'Escape');
    for (let i = 0; i < 3; i++) await press(page, 'ArrowDown');
    await press(page, 'Space');
    await appIs(page, 'title');
  }
  const checks = {
    named: picker.captions.map((c) => c.text).join(',') === 'Normal,Gamer',
    only: only === 'normal,gamer,back' && picker.captions.length === 2,
    readable: picker.captions.every((c) => c.label === c.text && c.fontPx >= 14 && c.inside && c.onScreen),
    starts: starts.every((s) => s.pass),
    opensOnNormal: opened.every((label) => label === 'Normal'),
    hoverFocuses: hovered === 'Gamer',
    deathMark:
      marks.rest.opacity === 0 &&
      marks.focus.opacity > 0.3 &&
      (device !== 'desktop' || marks.hover.opacity > 0.3) &&
      !marks.rest.onNormal,
  };
  return { screenshot: shots, picker, marks, starts, opened, checks, pass: Object.values(checks).every(Boolean) };
}
modes.title = true;

async function pause(session, { outDir, device }) {
  const { page } = session;
  await page.waitForTimeout(800);
  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction(() => window.__climb.getState().player.vel.x < 0, null, { timeout: 3000 }).catch(() => {});
  const moving = (await state(page)).player.vel.x;
  await press(page, 'Escape');
  const paused = await state(page);
  await page.waitForTimeout(2000);
  const held = await state(page);
  const screenshot = await shoot(page, outDir, `pause-${device}`);
  await press(page, 'Escape');
  await page.waitForTimeout(300);
  const resumed = await state(page);
  await page.keyboard.up('ArrowLeft');
  await page.waitForTimeout(300);
  const released = await state(page);
  const stillWhilePaused = held.tick === paused.tick && held.player.pos.x === paused.player.pos.x;
  const walksOnAfterResume = resumed.player.vel.x < 0 && resumed.tick > held.tick;
  return {
    screenshot,
    app: [paused.app, resumed.app],
    ticks: { paused: paused.tick, after2s: held.tick, resumed: resumed.tick },
    velX: { moving, resumed: resumed.player.vel.x, released: released.player.vel.x },
    pass:
      moving < 0 &&
      paused.app === 'paused' &&
      stillWhilePaused &&
      resumed.app === 'playing' &&
      walksOnAfterResume &&
      released.player.vel.x === 0,
  };
}

const rectOf = (page, selector) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const { left, top, right, bottom, width, height } = el.getBoundingClientRect();
    return { left, top, right, bottom, width, height };
  }, selector);

const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** One finger holds the stick, a second taps pause: Chromium fires click only for the primary pointer, so a click handler never hears the second. */
async function pauseWhileStickHeld({ page, cdp }) {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__climb.getState().app === 'playing', null, { timeout: 3000 });
  const stick = await rectOf(page, '[data-stick]');
  const pause = await rectOf(page, '.menu-pause');
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const x = stick.left + stick.width * 0.3;
  const y = (stick.top + stick.bottom) / 2;
  const finger = (dx) => ({ x: x + dx, y, id: 1 });
  await touch('touchStart', [finger(0)]);
  for (let i = 1; i <= 6; i++) {
    await touch('touchMove', [finger(i * 12)]);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(300);
  const velBefore = (await state(page)).player.vel.x;
  const tap = { x: pause.left + pause.width / 2, y: pause.top + pause.height / 2, id: 2 };
  await touch('touchStart', [finger(72), tap]);
  await page.waitForTimeout(80);
  await touch('touchEnd', [tap]);
  await page.waitForTimeout(500);
  const after = await state(page);
  await touch('touchEnd', []);
  return { app: after.app, velBefore };
}

async function pauseTouch(session, { outDir, device }) {
  const { page } = session;
  await page.waitForTimeout(800);
  const button = await rectOf(page, '.menu-pause');
  const meter = await rectOf(page, '#meter');
  const insets = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;padding:env(safe-area-inset-top) env(safe-area-inset-right) 0 env(safe-area-inset-left)';
    document.body.append(probe);
    const s = getComputedStyle(probe);
    const out = { top: parseFloat(s.paddingTop), right: parseFloat(s.paddingRight), left: parseFloat(s.paddingLeft) };
    probe.remove();
    return { ...out, width: innerWidth };
  });
  const playingShot = await shoot(page, outDir, `playing-${device}`);
  await page.locator('.menu-pause').tap();
  await page.waitForTimeout(200);
  const after = await state(page);
  const screenshot = await shoot(page, outDir, `pause-${device}`);
  const inside =
    button !== null &&
    button.top >= insets.top &&
    button.left >= insets.left &&
    button.right <= insets.width - insets.right &&
    button.width >= 44;
  const clearOfMeter = button !== null && meter !== null && !overlaps(button, meter);
  const heldStick = session.cdp ? await pauseWhileStickHeld(session) : null;
  return {
    screenshots: [playingShot, screenshot],
    heldStick,
    button,
    meter,
    insets,
    app: after.app,
    pass: inside && clearOfMeter && after.app === 'paused' && (heldStick === null || heldStick.app === 'paused'),
  };
}

async function hide(session, { outDir }) {
  const { page } = session;
  await page.waitForTimeout(800);
  const before = await app(page);
  await page.evaluate(() => window.__emu.hide());
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__emu.show());
  await page.waitForTimeout(300);
  const shown = await state(page);
  await page.waitForTimeout(500);
  const later = await state(page);
  const screenshot = await shoot(page, outDir, 'hidden-paused');
  return {
    screenshot,
    app: [before, shown.app],
    ticks: [shown.tick, later.tick],
    pass: before === 'playing' && shown.app === 'paused' && later.tick === shown.tick,
  };
}
hide.initScript = HIDDEN_TAB_EMULATION;

export async function openSettingsFromTitle(page) {
  await page.waitForTimeout(800);
  await press(page, 'ArrowDown');
  await press(page, 'Space');
}

async function volume(session, { outDir, device }) {
  const { page } = session;
  await openSettingsFromTitle(page);
  const screen = await app(page);
  for (let i = 0; i < 10; i++) await press(page, 'ArrowLeft');
  await press(page, 'ArrowDown');
  for (let i = 0; i < 5; i++) await press(page, 'ArrowLeft');
  const set = (await state(page)).settings;
  const screenshot = await shoot(page, outDir, `settings-${device}`);
  await page.reload();
  await page.waitForFunction(() => window.__climb !== undefined);
  const reloaded = (await state(page)).settings;
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  return {
    screenshot,
    screen,
    set: { music: set.music, sfx: set.sfx },
    reloaded: { music: reloaded.music, sfx: reloaded.sfx },
    pass: screen === 'settings' && reloaded.music === 0 && near(reloaded.sfx, 0.3),
  };
}
volume.title = true;

async function quality(session, { outDir, device }) {
  const { page } = session;
  const before = (await state(page)).quality;
  await openSettingsFromTitle(page);
  await press(page, 'ArrowDown');
  await press(page, 'ArrowDown');
  const onAuto = await focusedLabel(page);
  await press(page, 'ArrowRight');
  const onLow = await focusedLabel(page);
  const reloaded = page.waitForEvent('load');
  await press(page, 'Space');
  await reloaded;
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(500);
  const after = await state(page);
  const screenshot = await shoot(page, outDir, `quality-low-${device}`);
  return {
    screenshot,
    focused: [onAuto, onLow],
    quality: [before, after.quality],
    setting: after.settings.quality,
    pass: onLow === 'Graphics low' && after.quality === 'low' && after.settings.quality === 'low',
  };
}
quality.title = true;

async function walkScreen(page) {
  const seen = [];
  for (let i = 0; i < 6; i++) await press(page, 'ArrowUp', 20);
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 4; col++) {
      const id = await focusedId(page);
      if (!seen.includes(id)) seen.push(id);
      const ring = await page.evaluate(() => getComputedStyle(document.querySelector('#menu .focused')).boxShadow);
      const lit = id === 'gamer' ? 'rgb(255, 122, 69)' : 'rgb(82, 255, 198)';
      if (!ring.includes(lit)) return { seen, ringMissingAt: id };
      await press(page, 'ArrowRight', 20);
      if ((await focusedId(page)) === id) break;
    }
    for (let col = 0; col < 4; col++) await press(page, 'ArrowLeft', 20);
    const id = await focusedId(page);
    await press(page, 'ArrowDown', 20);
    if ((await focusedId(page)) === id) break;
  }
  return { seen };
}

const sameLabels = (seen, expected) => expected.every((l) => seen.includes(l)) && seen.length === expected.length;

async function keyboardOnly(session, { outDir, device }) {
  const { page } = session;
  await page.waitForTimeout(800);
  const checks = {};
  const expect = async (name, want) => {
    checks[name] = { app: await app(page), want };
    return checks[name].app === want;
  };
  const walks = {};
  const want = screenIds(device !== 'desktop');
  walks.title = await walkScreen(page);
  await press(page, 'ArrowUp');
  await press(page, 'ArrowUp');
  await press(page, 'Space');
  await expect('newClimb', 'newClimb');
  walks.newClimb = await walkScreen(page);
  await press(page, 'Escape');
  await expect('newClimb back', 'title');
  await press(page, 'ArrowDown');
  await press(page, 'Space');
  await expect('settings', 'settings');
  walks.settings = await walkScreen(page);
  const settingsShot = await shoot(page, outDir, `keyboard-settings-${device}`);
  await press(page, 'Escape');
  await expect('settings back', 'title');
  await press(page, 'ArrowUp');
  await startFromTitle(page);
  await expect('start', 'playing');
  await press(page, 'Escape');
  await expect('pause', 'paused');
  walks.paused = await walkScreen(page);
  for (let i = 0; i < 4; i++) await press(page, 'ArrowUp');
  await press(page, 'ArrowDown');
  await press(page, 'ArrowDown');
  await press(page, 'Space');
  await expect('pause settings', 'settings');
  await press(page, 'Escape');
  await expect('pause settings back', 'paused');
  const backOnSettings = await focusedId(page);
  await press(page, 'ArrowUp');
  await press(page, 'Space');
  await expect('restart', 'playing');
  await press(page, 'Escape');
  for (let i = 0; i < 3; i++) await press(page, 'ArrowDown');
  await press(page, 'Space');
  await expect('quit', 'title');
  await press(page, 'Escape');
  await expect('escape on title', 'title');
  const screensReached =
    sameLabels(walks.title.seen, want.title) &&
    sameLabels(walks.newClimb.seen, want.newClimb) &&
    sameLabels(walks.paused.seen, want.paused) &&
    sameLabels(walks.settings.seen, want.settings);
  const everyBack = Object.values(checks).every((c) => c.app === c.want);
  return {
    screenshot: settingsShot,
    walks,
    checks,
    backOnSettings,
    pass: screensReached && everyBack && backOnSettings === 'settings' && Object.values(walks).every((w) => !w.ringMissingAt),
  };
}
keyboardOnly.title = true;

async function touchSettings(session, { outDir, device }) {
  const { page } = session;
  await page.waitForTimeout(800);
  const jumpBefore = await rectOf(page, '[data-button="jump"]');
  await page.locator('.menu-pause').tap();
  await page.locator('#menu [data-id="settings"]').tap();
  const tapEnd = async (label, end) => {
    const track = await rectOf(page, `#menu [data-id="${label}"] .menu-track`);
    await page.touchscreen.tap(end === 'max' ? track.right - 2 : track.left + 2, (track.top + track.bottom) / 2);
    await page.waitForTimeout(150);
  };
  await tapEnd('touch-size', 'max');
  await tapEnd('touch-opacity', 'min');
  const jumpAfter = await rectOf(page, '[data-button="jump"]');
  const stickHeight = await rectOf(page, '[data-stick]');
  const opacity = await page.evaluate(() => ({
    jump: Number(getComputedStyle(document.querySelector('[data-button="jump"]')).opacity),
    stick: Number(getComputedStyle(document.querySelector('[data-stick]')).opacity),
    visible: getComputedStyle(document.querySelector('.touch-controls')).visibility,
  }));
  const settings = (await state(page)).settings.touch;
  const screenshot = await shoot(page, outDir, `settings-touch-${device}`);
  const panel = await rectOf(page, '#menu .menu-column');
  const zone = await rectOf(page, '.touch-controls');
  // The row also keeps Dash's room, so a narrow screen can run out of width before the buttons reach the full scale.
  const row = await page.evaluate(() => {
    const box = (q) => document.querySelector(q).getBoundingClientRect();
    const [stick, jump] = [box('[data-stick]'), box('[data-button="jump"]')];
    // Dash, hidden before its unlock, is 0.8 of Jump with a 12 px gap to Jump and 16 px to the stick.
    return { stickLeft: stick.left, slack: jump.left - stick.right - 16 - 0.8 * jump.width - 12, jumpRight: innerWidth - jump.right };
  });
  const rowFull = Math.abs(row.stickLeft - 16) < 0.5 && Math.abs(row.slack) < 0.5 && Math.abs(row.jumpRight - 16) < 0.5;
  const grew = jumpAfter.width / jumpBefore.width;
  return {
    screenshot,
    settings,
    jumpWidth: [jumpBefore.width, jumpAfter.width],
    rowFull,
    stickHeight: stickHeight.height,
    opacity,
    panelClearOfControls: panel.bottom <= zone.top + 0.5,
    pass:
      (Math.abs(grew - 1.5) < 0.02 || (grew > 1 && rowFull)) &&
      Math.abs(opacity.jump - 0.2) < 0.01 &&
      Math.abs(opacity.stick - 0.2) < 0.01 &&
      opacity.visible === 'visible' &&
      panel.bottom <= zone.top + 0.5,
  };
}

/** Whether every settings control lies inside the viewport with nothing, the touch buttons included, on top of it. */
const hitTestSettings = (page) =>
  page.evaluate(() => {
    const open = (el, x, y) => {
      const top = document.elementFromPoint(x, y);
      return top !== null && (top === el || el.contains(top));
    };
    const view = { width: innerWidth, height: innerHeight };
    return [...document.querySelectorAll('#menu [aria-label]')].map((el) => {
      const target = el.querySelector('.menu-track') ?? el;
      const r = target.getBoundingClientRect();
      const y = (r.top + r.bottom) / 2;
      const points = [[(r.left + r.right) / 2, y], ...(target === el ? [] : [[r.left + 2, y], [r.right - 2, y]])];
      const inside = r.left >= 0 && r.top >= 0 && r.right <= view.width && r.bottom <= view.height;
      return { label: el.getAttribute('aria-label'), inside, hittable: points.every(([x, py]) => open(el, x, py)) };
    });
  });

async function settingsReach(session, { outDir, device }) {
  const { page } = session;
  await openSettingsFromTitle(page);
  const portrait = page.viewportSize();
  const layouts = { portrait, landscape: { width: portrait.height, height: portrait.width } };
  const reach = {};
  const shots = [];
  for (const [orientation, size] of Object.entries(layouts)) {
    await page.setViewportSize(size);
    await page.waitForTimeout(400);
    const controls = await hitTestSettings(page);
    shots.push(await shoot(page, outDir, `settings-${orientation}-${device}`));
    reach[orientation] = { size, count: controls.length, unreachable: controls.filter((c) => !c.inside || !c.hittable).map((c) => c.label) };
  }
  return {
    screenshots: shots,
    reach,
    pass: Object.values(reach).every((r) => r.count >= 7 && r.unreachable.length === 0),
  };
}
settingsReach.title = true;

/** Pass `--query start=<lantern id>` for a pause menu with a lantern lit. */
async function screens(session, { outDir, device }) {
  const { page } = session;
  await page.waitForTimeout(1200);
  const shots = {};
  const shot = async (name) => {
    shots[name] = await shoot(page, outDir, `${name}-${device}`);
  };
  await shot('title');
  await press(page, 'Space');
  await appIs(page, 'newClimb');
  await shot('new-climb');
  await press(page, 'Escape');
  await press(page, 'ArrowDown');
  await press(page, 'Space');
  await appIs(page, 'settings');
  await shot('settings');
  if (device === 'desktop') {
    for (let i = 0; i < 3; i++) await press(page, 'ArrowDown');
    await press(page, 'Space');
    await appIs(page, 'controls');
    await shot('controls');
    await press(page, 'Escape');
  }
  await press(page, 'Escape');
  await appIs(page, 'title');
  await press(page, 'ArrowUp');
  await press(page, 'ArrowUp');
  await startFromTitle(page);
  await page.waitForTimeout(500);
  await press(page, 'Escape');
  await appIs(page, 'paused');
  await shot('pause');
  const base = Object.keys(shots).length;
  for (let i = 0; i < 3; i++) await press(page, 'ArrowDown');
  await press(page, 'Space');
  await appIs(page, 'title');
  const saved = (await focusedId(page)) === 'continue';
  if (saved) {
    await shot('title-continue');
    await press(page, 'ArrowDown');
    await press(page, 'Space');
    await appIs(page, 'newClimb');
    await shot('new-climb-saved');
  }
  return { screenshots: shots, saved, pass: base === (device === 'desktop' ? 5 : 4) };
}
screens.title = true;

/** The share of the screen that changes when the game's canvas goes away, which is none of it when nothing of the world shows. */
async function worldShare(page) {
  await page.waitForTimeout(600);
  const look = async () => (await page.screenshot({ animations: 'disabled' })).toString('base64');
  const hud = await page.evaluate(() => getComputedStyle(document.querySelector('#meter')).visibility);
  const shown = await look();
  await page.evaluate(() => (document.querySelector('canvas').style.visibility = 'hidden'));
  const without = await look();
  await page.evaluate(() => (document.querySelector('canvas').style.visibility = ''));
  const { pixels, changed } = await diffPngs(page, shown, without);
  return { share: changed / pixels, hud };
}

async function backdrop(session, { outDir, device }) {
  const { page } = session;
  await page.waitForTimeout(1200);
  const seen = {};
  const look = async (name, want) => {
    await appIs(page, want);
    seen[name] = { app: await app(page), want, ...(await worldShare(page)) };
  };
  await look('title', 'title');
  const screenshots = [await shoot(page, outDir, `backdrop-title-${device}`)];
  await press(page, 'Space');
  await look('newClimb', 'newClimb');
  await press(page, 'Escape');
  await press(page, 'ArrowDown');
  await press(page, 'Space');
  await look('settings', 'settings');
  if (device === 'desktop') {
    await page.locator('#menu [data-id="controls"]').click();
    await look('controls', 'controls');
    await press(page, 'Escape');
  }
  await press(page, 'Escape');
  await press(page, 'ArrowUp');
  await startFromTitle(page);
  await look('playing', 'playing');
  await press(page, 'Escape');
  await look('paused', 'paused');
  screenshots.push(await shoot(page, outDir, `backdrop-paused-${device}`));
  await page.locator('#menu [data-id="settings"]').click();
  await look('paused settings', 'settings');
  await press(page, 'Escape');
  const coversAtOnce = await page.evaluate(() => {
    document.querySelector('#menu [data-id="quit"]').click();
    return getComputedStyle(document.querySelector('#title-scene')).opacity === '1';
  });
  await look('quit', 'title');
  const fromTitle = ['title', 'newClimb', 'settings', 'controls', 'quit'];
  const right = ([name, { app: at, want, share, hud }]) =>
    at === want && (fromTitle.includes(name) ? share === 0 && hud === 'hidden' : share > 0.3);
  return { screenshots, seen, coversAtOnce, pass: coversAtOnce && Object.entries(seen).every(right) };
}
backdrop.title = true;

export const menuScenarios = {
  'menu-backdrop': backdrop,
  'menu-screens': screens,
  'menu-settings-reach': settingsReach,
  'menu-title': title,
  'menu-start': start,
  'menu-modes': modes,
  'menu-pause': pause,
  'menu-pause-touch': pauseTouch,
  'menu-hide': hide,
  'menu-volume': volume,
  'menu-quality': quality,
  'menu-keyboard': keyboardOnly,
  'menu-touch-settings': touchSettings,
};
