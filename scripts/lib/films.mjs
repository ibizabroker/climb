import { getState, shoot, waitFor } from './movement.mjs';

/** The first section of Biome 2, which tells its page from Biome 1's. */
const BIOME_2 = '2a-shore';
const START = 'e-crown:1';
const SKIP_HOLD_MS = 1300;

/**
 * Samples the page every 40 ms into sessionStorage, which lasts through the reload a crossing makes: when it was, the
 * world's first section, the screen, the steps and the climb's clock, and the film's picture time.
 */
function SAMPLER() {
  setInterval(() => {
    const hook = window.__climb;
    if (!hook) return;
    const s = hook.getState();
    const rows = JSON.parse(sessionStorage.getItem('filmSamples') ?? '[]');
    rows.push([Math.round(performance.timeOrigin + performance.now()), s.world.entities.sections[0].id, s.app, s.tick, s.run.step, s.clock, s.film.currentTime, s.film.paused, s.film.muted, s.film.source.split('.').pop()]);
    sessionStorage.setItem('filmSamples', JSON.stringify(rows));
  }, 40);
}

const rowsOf = async (page) =>
  (await page.evaluate(() => JSON.parse(sessionStorage.getItem('filmSamples') ?? '[]'))).map(([t, world, app, tick, step, clock, at, paused, muted, format]) => ({ t, world, app, tick, step, clock, at, paused, muted, format }));

/** Umbo flies on god mode's flight keys to `target`, until the gate finishes the biome and the film begins. */
async function flyTo(page, target) {
  const held = new Set();
  const set = async (key, on) => {
    if (on === held.has(key)) return;
    await (on ? page.keyboard.down(key) : page.keyboard.up(key));
    if (on) held.add(key);
    else held.delete(key);
  };
  await page.keyboard.press('KeyF');
  for (let i = 0; i < 600; i++) {
    const { player, app } = await getState(page);
    if (app !== 'playing') break;
    const dx = target.x - player.pos.x;
    const dy = target.y - player.pos.y;
    await set('Shift', Math.hypot(dx, dy) > 15);
    await set('ArrowUp', dy > 0.25);
    await set('ArrowDown', dy < -0.25);
    await set('ArrowRight', dx > 0.25);
    await set('ArrowLeft', dx < -0.25);
  }
  for (const key of [...held]) await set(key, false);
}

/** Holds a key on a desktop and a finger on a phone, for longer than the skip's hold time. */
async function hold(page, device) {
  if (device === 'desktop') {
    await page.keyboard.down('KeyQ');
    await page.waitForTimeout(SKIP_HOLD_MS);
    await page.keyboard.up('KeyQ');
  } else {
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true })));
    await page.waitForTimeout(SKIP_HOLD_MS);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', bubbles: true })));
  }
}

const columnOf = (page) =>
  page.evaluate(() => {
    const box = document.querySelector('.film')?.getBoundingClientRect();
    const video = document.querySelector('.film video');
    if (!box) return null;
    return {
      left: box.left,
      top: box.top,
      width: box.width,
      height: box.height,
      screenWidth: innerWidth,
      screenHeight: innerHeight,
      fit: video ? getComputedStyle(video).objectFit : null,
      source: window.__climb.getState().film.source,
    };
  });

/** What one phase of the page's samples says: its length in seconds, and every distinct step count and clock value in it. */
function phaseOf(rows, world, app = 'film') {
  const own = rows.filter((row) => row.app === app && (world === BIOME_2 ? row.world === BIOME_2 : row.world !== BIOME_2));
  return {
    samples: own.length,
    seconds: own.length ? (own.at(-1).t - own[0].t) / 1000 : 0,
    ticks: [...new Set(own.map((row) => row.tick))],
    steps: [...new Set(own.map((row) => row.step))],
    clock: [...new Set(own.map((row) => row.clock))],
    pictureTo: Math.max(0, ...own.map((row) => row.at)),
    format: own.find((row) => row.format)?.format ?? null,
    soundOn: own.some((row) => row.muted === false),
  };
}

/**
 * One crossing of Biome 1's gate on god mode: the end film, the fade, the page that Biome 2 boots, and its start film.
 * `during` runs a hold or a check once the end film is showing.
 */
async function crossOnce(page, device, port, { during, screenshot }) {
  await page.goto(`http://localhost:${port}/?world=biome-1&start=${START}&god&film&play`);
  await page.evaluate(() => sessionStorage.removeItem('filmSamples'));
  await waitFor(page, () => window.__climb?.getState().player.mode.kind === 'grounded');
  const { world } = await getState(page);
  const gate = world.entities.shrines.find((shrine) => shrine.kind === 'gate');
  await flyTo(page, { x: gate.base.x, y: gate.base.y + 1 });
  await waitFor(page, () => window.__climb.getState().app === 'film');
  if (screenshot) await waitFor(page, () => window.__climb.getState().film.currentTime > 1);
  const column = await columnOf(page);
  const shot = screenshot ? await shoot(page, screenshot.dir, `${screenshot.name}-${device}`) : null;
  const held = await during?.();
  await waitFor(page, (arrival) => window.__climb?.getState().world.entities.sections[0].id === arrival && window.__climb.getState().app === 'playing', BIOME_2);
  await page.waitForTimeout(600);
  return { rows: await rowsOf(page), column, shot, held };
}

const close = (a, b) => Math.abs(a - b) <= 1;

/** Whether the overlay fills the whole window, crops its picture to do it, and plays the wide file. */
const fillsWindow = (box) =>
  box !== null && close(box.left, 0) && close(box.top, 0) && close(box.width, box.screenWidth) && close(box.height, box.screenHeight) && box.fit === 'cover' && /\/films\/wide\/[^/]+\.mp4$/.test(box.source);

/** Whether the overlay is the game column, which is the full width of a phone, and plays the tall file. */
const coversColumn = (box) =>
  box !== null && close(box.width, box.screenWidth) && close(box.height, box.screenHeight) && /\/films\/tall\/[^/]+\.mp4$/.test(box.source);

/**
 * Crosses Biome 1's gate four times on `?god`: the first showing, which cannot be skipped; a second, which a hold skips;
 * a third with every film file broken, which must not hang; and a fourth paused from outside the game, which must end
 * on its own. The samples show that no step and no clock time passed while a film played, on the page that ends Biome 1
 * and on the page that boots Biome 2.
 */
async function filmGate({ page }, { outDir, device, port }) {
  await page.addInitScript(SAMPLER);
  await page.goto(`http://localhost:${port}/`);
  await page.evaluate(() => localStorage.clear());

  const first = await crossOnce(page, device, port, {
    screenshot: { dir: outDir, name: 'film-end' },
    during: async () => {
      let ultrawide = null;
      if (device === 'desktop') {
        await page.setViewportSize({ width: 2560, height: 1080 });
        await page.waitForTimeout(300);
        ultrawide = { box: await columnOf(page), shot: await shoot(page, outDir, 'film-end-ultrawide-desktop') };
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.waitForTimeout(300);
      }
      const before = await getState(page);
      const hide = (hidden) =>
        page.evaluate((value) => {
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (value ? 'hidden' : 'visible') });
          document.dispatchEvent(new Event('visibilitychange'));
        }, hidden);
      await hide(true);
      await page.waitForTimeout(1500);
      const away = await getState(page);
      await hide(false);
      await page.waitForTimeout(500);
      const back = await getState(page);
      await hold(page, device);
      return {
        app: (await getState(page)).app,
        ultrawide,
        resume: { pausedWhileHidden: away.film.paused, playsAgain: !back.film.paused && back.film.currentTime > away.film.currentTime, stillFilm: back.app === 'film', stepsHeld: back.tick === before.tick },
      };
    },
  });
  const endFirst = phaseOf(first.rows, 'biome-1');
  const arriveFirst = phaseOf(first.rows, BIOME_2);

  const second = await crossOnce(page, device, port, {
    during: async () => {
      await page.waitForTimeout(700);
      await hold(page, device);
    },
  });
  const endSecond = phaseOf(second.rows, 'biome-1');

  const clip = /\/films\/(tall|wide)\/[^/]+\.mp4$/;
  await page.route(clip, (route) => route.fulfill({ status: 200, contentType: 'video/mp4', body: 'not a film' }));
  const refused = await crossOnce(page, device, port, {});
  await page.unroute(clip);
  const endRefused = phaseOf(refused.rows, 'biome-1');

  const paused = await crossOnce(page, device, port, {
    during: async () => {
      await waitFor(page, () => window.__climb.getState().film.currentTime > 0.5);
      await page.evaluate(() => document.querySelector('.film video').pause());
      const endedAlone = await page.waitForFunction(() => window.__climb.getState().app !== 'film', undefined, { timeout: 12_000 }).then(() => true, () => false);
      if (!endedAlone) await hold(page, device);
      return endedAlone;
    },
  });

  const afterArrival = first.rows.filter((row) => row.world === BIOME_2 && row.app === 'playing');
  const arrivalRows = first.rows.filter((row) => row.world === BIOME_2);
  const frozen = (phase) => phase.samples > 20 && phase.ticks.length === 1 && phase.steps.length === 1 && phase.clock.length === 1;
  const checks = {
    overlayFitsScreen: device === 'desktop' ? fillsWindow(first.column) : coversColumn(first.column),
    overlayFillsUltrawide: device !== 'desktop' || fillsWindow(first.held.ultrawide?.box ?? null),
    endFilmClockFrozen: frozen(endFirst) && endFirst.clock[0] > 0,
    endFilmPlayedThrough: endFirst.pictureTo > 2.5 && first.held.app === 'film',
    arrivalFilmBeforeAnyStep: arrivalRows[0]?.app === 'film' && arrivalRows[0].tick === 0,
    arrivalFilmClockFrozen: frozen(arriveFirst) && arriveFirst.ticks[0] === 0 && arriveFirst.clock[0] === 0,
    filmResumesAfterHiddenTab: Object.values(first.held.resume).every(Boolean),
    playAfterFilmSteps: afterArrival.length > 0 && afterArrival.at(-1).tick > 0,
    heldFilmSkips: endSecond.seconds > 0 && endSecond.seconds < 3.2 && endSecond.pictureTo < 2.5,
    heldClockFrozen: frozen(endSecond),
    pausedFilmEnds: paused.held,
    refusedFilmDoesNotHang: endRefused.seconds < 3 && refused.rows.some((row) => row.world === BIOME_2 && row.app === 'playing'),
  };
  return { screenshot: first.shot, ultrawideScreenshot: first.held.ultrawide?.shot, column: first.column, ultrawide: first.held.ultrawide?.box, resume: first.held.resume, endFirst, arriveFirst, endSecond, endRefused, checks, pass: Object.values(checks).every(Boolean) };
}

export const filmScenarios = { 'film-gate': filmGate };
