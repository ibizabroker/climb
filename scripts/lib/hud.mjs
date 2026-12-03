import { getState, scriptInput, shoot, waitFor } from './movement.mjs';
import { openTitle, press, startFromTitle } from './save.mjs';
import { rectOf } from './touch.mjs';
import { checkWordless } from './wordless.mjs';

const WORLD = 'proving-lanterns';
const CROWN = 'proving-crown';
const STEP_HZ = 120;
const HUD_SELECTOR = '#menu, .menu-pause, #meter, .card';
/** The step count the timer lane waits for: 65 seconds of the run. */
const SIXTY_FIVE_SECONDS = 65 * STEP_HZ;
/** The end card ignores input this soon after it shows (END_CARD_LOCK_MS in src/ui/cards.ts). */
const LOCK_MS = 2000;

/** The timer as `m:ss.t`, cut to the tenth as the HUD cuts it. */
export const timerText = (steps) => {
  const tenths = Math.floor((steps * 10) / STEP_HZ);
  const seconds = Math.floor(tenths / 10);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}.${tenths % 10}`;
};

const meterText = (page) =>
  page.evaluate(() => ({
    climb: document.querySelector('.meter-climb')?.textContent ?? null,
    best: document.querySelector('.meter-best')?.textContent ?? null,
    timer: document.querySelector('.meter-timer')?.textContent ?? null,
  }));

const cardState = (page, selector) =>
  page.evaluate((query) => {
    const el = document.querySelector(query);
    if (!el) return { exists: false, shown: false, opacity: 0, text: '', dots: 0, taken: 0 };
    const style = getComputedStyle(el);
    return {
      exists: true,
      shown: !el.hidden && style.display !== 'none',
      opacity: Number(style.opacity),
      text: el.querySelector('.card-time')?.textContent ?? '',
      best: el.querySelector('.card-best') !== null,
      dots: el.querySelectorAll('.card-dot').length,
      taken: el.querySelectorAll('.card-dot.taken').length,
    };
  }, selector);

async function playingWordless({ page }, { outDir, device }) {
  await openTitle(page, WORLD);
  await startFromTitle(page, 'gamer');
  await page.waitForTimeout(600);
  const gamer = await checkWordless(page, HUD_SELECTOR);
  const screenshot = await shoot(page, outDir, `hud-play-${device}`);
  await openTitle(page, WORLD);
  await startFromTitle(page, 'normal');
  await page.waitForTimeout(3200);
  const normal = await checkWordless(page, HUD_SELECTOR);
  const normalShot = await shoot(page, outDir, `hud-play-normal-${device}`);
  const checks = { gamer: gamer.pass, normal: normal.pass, timerOnlyInGamer: (await meterText(page)).timer === '' };
  return { screenshot: [screenshot, normalShot], gamer, normal, checks, pass: Object.values(checks).every(Boolean) };
}

async function gamerTimer({ page }, { outDir, device }) {
  await openTitle(page, WORLD);
  await startFromTitle(page, 'gamer');
  await page.waitForFunction((steps) => window.__climb.getState().run.step >= steps, SIXTY_FIVE_SECONDS, { polling: 'raf', timeout: 120_000 });
  const read = await page.evaluate(() => ({ step: window.__climb.getState().run.step, timer: document.querySelector('.meter-timer')?.textContent }));
  const screenshot = await shoot(page, outDir, `timer-${device}`);
  const shownTenths = (text) => {
    const [, m, s, t] = /^(\d+):(\d\d)\.(\d)$/.exec(text ?? '') ?? [];
    return m === undefined ? NaN : (Number(m) * 60 + Number(s)) * 10 + Number(t);
  };
  const tenths = shownTenths(read.timer);
  const checks = { reads65s: tenths >= 650 && tenths <= 651, matchesRun: Math.abs(tenths - Math.floor((read.step * 10) / STEP_HZ)) <= 1 };
  return { screenshot, read, checks, pass: Object.values(checks).every(Boolean) };
}

async function titleCard({ page }, { outDir, device }) {
  await openTitle(page, WORLD);
  const before = await getState(page);
  await startFromTitle(page, 'normal');
  await page.waitForTimeout(700);
  const early = await cardState(page, '.card-title');
  const screenshot = await shoot(page, outDir, `title-card-${device}`);
  const during = await getState(page);
  await page.waitForTimeout(3200);
  const late = await cardState(page, '.card-title');
  const after = await getState(page);
  const checks = {
    shown: early.shown && early.opacity > 0.3,
    simKeptStepping: during.tick > before.tick && after.tick - during.tick > STEP_HZ * 2,
    playing: during.app === 'playing',
    gone: !late.shown,
  };
  return { screenshot, early, late, ticks: [before.tick, during.tick, after.tick], checks, pass: Object.values(checks).every(Boolean) };
}

/** Starts a normal climb of the crown world and walks it to the finish, with the end card up. */
async function reachEnd(page) {
  await openTitle(page, CROWN);
  await page.evaluate(() => localStorage.clear());
  await openTitle(page, CROWN);
  await startFromTitle(page, 'normal');
  await page.waitForTimeout(3000);
  const base = await scriptInput(page, [{ step: 0, button: 'right', down: true }, { step: 400, button: 'right', down: false }]);
  await waitFor(page, () => window.__climb.getState().app === 'finished');
  return base;
}

async function endCard({ page }, { outDir, device }) {
  const base = await reachEnd(page);
  const finished = await getState(page);
  const card = await cardState(page, '.card-end');
  await page.waitForTimeout(900);
  const score = await page.evaluate(() => window.__climb.audio());
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  const early = (await getState(page)).app;
  await page.waitForTimeout(LOCK_MS);
  // The card waits for the gate to open, so it is whole only now.
  const screenshot = await shoot(page, outDir, `end-card-${device}`);
  await press(page, 'Space');
  await waitFor(page, () => window.__climb.getState().app === 'title');
  const bests = await page.evaluate(() => localStorage.getItem('climb.best.v1'));
  const steps = finished.run.finishedAt;
  const checks = {
    finished: finished.app === 'finished' && steps !== null,
    cardShown: card.shown,
    exactTime: card.text === timerText(steps),
    bestMark: card.best === true,
    dotsMatchSeeds: card.dots === finished.world.entities.seeds.length,
    scoreAudible: score.music !== null && score.live > 0,
    earlyInputIgnored: early === 'finished',
    lateInputReturnsToTitle: (await getState(page)).app === 'title',
    bestKept: JSON.parse(bests ?? '{}').times?.[`${CROWN}/normal`] === steps,
  };
  return { screenshot, base, steps, card, score, early, bests, checks, pass: Object.values(checks).every(Boolean) };
}

/** A tap on the end card closes it and is spent there: the click after it must not press the title button under the finger. */
async function endCardTap({ page }, { outDir, device }) {
  await openTitle(page, CROWN);
  await page.evaluate(() => localStorage.clear());
  await openTitle(page, CROWN);
  const target = await page.evaluate(() => {
    const rect = document.querySelector('#menu [aria-label]')?.getBoundingClientRect();
    return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
  });
  await reachEnd(page);
  await page.waitForTimeout(LOCK_MS + 300);
  const point = target ?? { x: 100, y: 100 };
  await page.touchscreen.tap(point.x, point.y);
  await page.waitForTimeout(700);
  const app = (await getState(page)).app;
  const screenshot = await shoot(page, outDir, `end-card-tap-${device}`);
  const checks = { hadTitleButton: target !== null, endsOnTitle: app === 'title' };
  return { screenshot, target, app, checks, pass: Object.values(checks).every(Boolean) };
}

async function safeArea({ page }, { outDir, device }) {
  await openTitle(page, WORLD);
  await startFromTitle(page, 'gamer');
  await waitFor(page, () => window.__climb.getState().run.step > 60);
  const meter = await rectOf(page, 'meter', '#meter');
  const timer = await rectOf(page, 'timer', '.meter-timer');
  const pause = await rectOf(page, 'pause', '.menu-pause');
  const safe = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) 0 env(safe-area-inset-left,0px)';
    document.body.append(probe);
    const style = getComputedStyle(probe);
    const inset = { top: parseFloat(style.paddingTop), right: parseFloat(style.paddingRight), left: parseFloat(style.paddingLeft) };
    probe.remove();
    return { ...inset, width: innerWidth, height: innerHeight };
  });
  const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
  const checks = {
    meterOnScreen: meter.left >= safe.left && meter.right <= safe.width - safe.right && meter.top >= safe.top,
    timerInsideMeter: timer.bottom <= meter.bottom + 0.5 && timer.height > 0,
    clearOfPause: pause === null || apart(meter, pause),
  };
  const screenshot = await shoot(page, outDir, `hud-safe-area-${device}`);
  return { screenshot, meter, timer, pause, safe, checks, pass: Object.values(checks).every(Boolean) };
}

for (const scenario of [playingWordless, gamerTimer, titleCard, endCard, endCardTap, safeArea]) scenario.title = true;

export const hudScenarios = {
  'hud-wordless': playingWordless,
  'hud-timer': gamerTimer,
  'hud-title-card': titleCard,
  'hud-end-card': endCard,
  'hud-end-card-tap': endCardTap,
  'hud-safe-area': safeArea,
};
