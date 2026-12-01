import { devQuery } from './browser.mjs';
import { join } from 'node:path';
import { movementScenarios } from './movement.mjs';

const getState = (page) => page.evaluate(() => window.__climb.getState());

async function openFresh(page, query, storage) {
  const { origin } = new URL(page.url());
  await page.evaluate((value) => {
    localStorage.clear();
    if (value !== null) localStorage.setItem('climb.tuning.v1', value);
  }, storage);
  await page.goto(`${origin}/${devQuery(query)}`);
  await ready(page);
}

/** Waits for the game, then taps the panel's title if it shows collapsed, as it starts on coarse pointers. */
async function ready(page) {
  await page.waitForFunction(() => window.__climb !== undefined);
  const root = page.locator('.lil-gui.lil-root');
  if ((await root.isVisible()) && (await root.evaluate((element) => element.classList.contains('lil-closed')))) {
    await root.locator('> .lil-title').click();
  }
}

const controller = (page, label) =>
  page.locator('.lil-gui .lil-controller', { has: page.locator('.lil-name', { hasText: new RegExp(`^${label}$`) }) });

async function setField(page, key, value) {
  const input = controller(page, key).locator('input').first();
  await input.fill(String(value));
  await input.press('Enter');
}

const clickButton = (page, label) => controller(page, label).locator('button').click();

async function derivedApex(page) {
  const text = await controller(page, 'full-jump apex \\(tiles\\)').locator('input').inputValue();
  return Number(text);
}

async function shoot(page, outDir, name) {
  const path = join(outDir, `${name}.png`);
  await page.screenshot({ path });
  return path;
}

async function panel(session, options) {
  const { page, isChromium } = session;
  const { outDir, device } = options;
  const mobile = device === 'iphone-13';
  await openFresh(page, '?debug', null);
  const defaults = (await getState(page)).tuning;
  const keys = Object.keys(defaults);

  const shown = await page.locator('.lil-gui .lil-controller .lil-name').allTextContents();
  const missing = keys.filter((key) => !shown.includes(key));
  const openShot = await shoot(page, outDir, mobile ? 'panel-mobile' : 'panel-open');

  const checks = { everyFieldListed: missing.length === 0 };
  const result = { screenshot: openShot, missing, checks };

  if (mobile) {
    const view = await page.evaluate(() => ({
      scale: window.visualViewport?.scale ?? 1,
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      panelHeight: document.querySelector('.lil-gui.lil-root')?.getBoundingClientRect().height ?? 0,
      innerHeight: window.innerHeight,
    }));
    await setField(page, 'gravity', 50);
    const after = await page.evaluate(() => window.visualViewport?.scale ?? 1);
    checks.noZoom = view.scale === 1 && after === 1 && !view.overflowX;
    checks.panelFits = view.panelHeight <= view.innerHeight;
    result.view = { ...view, scaleAfterEdit: after };
    return { ...result, pass: Object.values(checks).every(Boolean) };
  }

  await page.keyboard.press('Backquote');
  checks.backtickHides = !(await page.locator('.lil-gui.lil-root').isVisible());
  await page.keyboard.press('Backquote');
  checks.backtickShows = await page.locator('.lil-gui.lil-root').isVisible();

  await setField(page, 'gravity', defaults.gravity * 2);
  await page.waitForTimeout(100);
  const edited = (await getState(page)).tuning.gravity;
  const shownApex = await derivedApex(page);
  await page.waitForFunction(() => window.__climb.getState().player.mode.kind === 'grounded');
  const jump = await movementScenarios['full-jump'](session, { outDir, device });
  await page.screenshot({ path: join(outDir, 'gravity-edit.png') });
  checks.gravityApplied = edited === defaults.gravity * 2;
  checks.apexMatchesPanel = Math.abs(jump.apex - shownApex) <= 0.1 * shownApex;
  checks.apexAboutHalf = Math.abs(jump.apex / 4.0833 - 0.5) <= 0.1;
  result.gravity = { edited, jumpApex: jump.apex, panelApex: shownApex };

  await setField(page, 'runSpeed', 6);
  await setField(page, 'coyoteMs', 150);
  await page.reload();
  await ready(page);
  const persisted = (await getState(page)).tuning;
  checks.persisted =
    persisted.gravity === edited && persisted.runSpeed === 6 && persisted.coyoteMs === 150;
  await shoot(page, outDir, 'persisted');

  await clickButton(page, 'Reset');
  const reset = (await getState(page)).tuning;
  checks.resetToDefaults = JSON.stringify(reset) === JSON.stringify(defaults);
  await shoot(page, outDir, 'reset');

  if (isChromium) {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await setField(page, 'jumpVelocity', 18);
    await clickButton(page, 'Copy JSON');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    const live = (await getState(page)).tuning;
    checks.copyJsonMatches = JSON.stringify(JSON.parse(copied)) === JSON.stringify(live);
    await shoot(page, outDir, 'copy-json');
  }

  const corruptValue = JSON.stringify({ ...defaults, gravity: 'heavy', runSpeed: 7 });
  await openFresh(page, '', corruptValue);
  const parsed = (await getState(page)).tuning;
  checks.corruptFieldDefaults =
    parsed.gravity === defaults.gravity &&
    parsed.runSpeed === 7;
  await openFresh(page, '', '{not json');
  checks.garbageStorageDefaults =
    JSON.stringify((await getState(page)).tuning) === JSON.stringify(defaults);
  await shoot(page, outDir, 'corrupt-storage');

  await openFresh(page, '', null);
  checks.hiddenWithoutDebug = !(await page.locator('.lil-gui.lil-root').isVisible());
  await page.keyboard.press('Backquote');
  checks.backtickOpensWithoutDebug = await page.locator('.lil-gui.lil-root').isVisible();
  await shoot(page, outDir, 'prod-no-panel');

  return { ...result, pass: Object.values(checks).every(Boolean) };
}

const BUTTONS = ['left', 'right', 'jump'];
const SCRIPT_STEPS = 2400;
const SETTLE_TIMEOUT_MS = 60_000;

function mulberry32(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function scriptedRun(seed) {
  const random = mulberry32(seed);
  const down = new Set();
  const events = [];
  for (let step = 0; step < SCRIPT_STEPS; step += 1 + Math.floor(random() * 12)) {
    const button = BUTTONS[Math.floor(random() * BUTTONS.length)];
    const nowDown = !down.has(button);
    if (nowDown) down.add(button);
    else down.delete(button);
    events.push({ step, button, down: nowDown });
  }
  for (const button of down) events.push({ step: SCRIPT_STEPS, button, down: false });
  return events;
}

const settled = (page, timeout) =>
  page.waitForFunction(
    () => {
      const { replay: r, player } = window.__climb.getState();
      return r.mode === 'live' && player.mode.kind === 'grounded' && player.vel.x === 0;
    },
    undefined,
    { polling: 'raf', timeout },
  );

async function replay(session, options) {
  const { page } = session;
  const { outDir, device } = options;
  await openFresh(page, '?debug', null);

  const events = scriptedRun(42);
  await page.evaluate((scripted) => {
    const record = [...document.querySelectorAll('.lil-gui button')].find(
      (b) => b.textContent === 'Record',
    );
    record.click();
    window.__climb.scriptInput(scripted);
  }, events);
  await page.waitForFunction(
    (lastStep) => {
      const { replay: r, player } = window.__climb.getState();
      return (
        r.mode === 'recording' &&
        r.step > lastStep &&
        player.mode.kind === 'grounded' &&
        player.vel.x === 0
      );
    },
    SCRIPT_STEPS,
    { polling: 'raf', timeout: SETTLE_TIMEOUT_MS },
  );
  const recordedFinal = await page.evaluate(() => {
    [...document.querySelectorAll('.lil-gui button')].find((b) => b.textContent === 'Stop').click();
    return window.__climb.getState().player;
  });
  const json = await page.evaluate(() => window.__climb.lastReplay());
  const rows = JSON.parse(json).frames;
  const steps = rows.reduce((sum, [count]) => sum + count, 0);

  await clickButton(page, 'Replay last');
  const midway = await page.evaluate(() => window.__climb.getState().replay.mode);
  await settled(page, SETTLE_TIMEOUT_MS);
  const afterButton = (await getState(page)).player;

  await page.evaluate((text) => window.__climb.loadReplay(text), json);
  await settled(page, SETTLE_TIMEOUT_MS);
  const afterLoad = (await getState(page)).player;
  const screenshot = await shoot(page, outDir, device === 'desktop' ? 'replay' : `replay-${device}`);

  const same = (a) => JSON.stringify(a) === JSON.stringify(recordedFinal);
  const checks = {
    recordedWholeScript: steps > SCRIPT_STEPS,
    scriptJumped: rows.some(([, , , jumpPressed]) => jumpPressed === 1),
    scriptMoved: rows.some(([, move]) => move !== 0),
    replayStarted: midway === 'playing',
    replayButtonSameFinal: same(afterButton),
    loadReplaySameFinal: same(afterLoad),
  };
  return {
    screenshot,
    steps,
    recordedFinal: recordedFinal.pos,
    replayedFinal: afterButton.pos,
    checks,
    pass: Object.values(checks).every(Boolean),
  };
}

export const panelScenarios = { panel, replay };
