import { checkWordless } from './wordless.mjs';
import { openSettingsFromTitle, press, shoot, startFromTitle } from './menus.mjs';

const state = (page) => page.evaluate(() => window.__climb.getState());
const labels = (page) => page.evaluate(() => [...document.querySelectorAll('#menu [aria-label]')].map((el) => el.getAttribute('aria-label')));
const focusedLabel = (page) => page.evaluate(() => document.querySelector('#menu .focused')?.getAttribute('aria-label') ?? null);

/** How high Umbo gets above the ground in the half second after a key goes down. */
async function jumpWith(page, key) {
  await page.waitForFunction(() => window.__climb.getState().player.mode.kind === 'grounded', null, { timeout: 4000 });
  const floor = (await state(page)).player.pos.y;
  const rise = page.evaluate(
    (y0) =>
      new Promise((resolve) => {
        let highest = 0;
        const end = performance.now() + 500;
        const frame = () => {
          highest = Math.max(highest, window.__climb.getState().player.pos.y - y0);
          if (performance.now() < end) requestAnimationFrame(frame);
          else resolve(highest);
        };
        frame();
      }),
    floor,
  );
  await press(page, key, 120);
  return rise;
}

/** The Controls row exists on a keyboard device and is absent on a touch-first one. */
async function phoneHasNoControls(page, outDir, device) {
  await openSettingsFromTitle(page);
  const found = await labels(page);
  const screenshot = await shoot(page, outDir, `controls-absent-${device}`);
  const wordless = await checkWordless(page);
  return {
    screenshot,
    labels: found,
    wordless,
    pass: (await state(page)).app === 'settings' && !found.includes('Controls') && found.includes('Touch button size') && wordless.pass,
  };
}

async function controlsRebind(session, { outDir, device }) {
  const { page } = session;
  await page.waitForTimeout(800);
  if (device !== 'desktop') return phoneHasNoControls(page, outDir, device);

  await openSettingsFromTitle(page);
  for (let i = 0; i < 3; i++) await press(page, 'ArrowDown');
  const onControls = await focusedLabel(page);
  await press(page, 'Space');
  const opened = (await state(page)).app;
  const defaultShot = await shoot(page, outDir, `controls-default-${device}`);
  const defaultWordless = await checkWordless(page);
  const dashCaps = await page.evaluate(() => [...document.querySelectorAll('#menu [aria-label^="Dash:"] .menu-keycap')].map((cap) => cap.dataset.code ?? null));
  const slots = await labels(page);
  const spare = slots.filter((label) => label.endsWith(': empty'));
  const jumpCaps = await page.evaluate(() => [...document.querySelectorAll('#menu [aria-label^="Jump:"] .menu-keycap')].map((cap) => cap.dataset.code ?? null));
  const fits = await page.evaluate(() => {
    const panel = document.querySelector('#menu .menu-panel').getBoundingClientRect();
    return [...document.querySelectorAll('#menu .menu-row > *')].every((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= panel.left && r.right <= panel.right;
    });
  });
  for (let i = 0; i < 2; i++) await press(page, 'ArrowDown');
  const onJump = await focusedLabel(page);
  await press(page, 'Space');
  const listening = await page.evaluate(() => document.querySelectorAll('#menu .listening[aria-pressed="true"]').length);
  const announced = await page.evaluate(() => document.querySelector('.menu-live').textContent);
  const listeningShot = await shoot(page, outDir, `controls-listening-${device}`);
  await press(page, 'Escape');
  const cancelled = { app: (await state(page)).app, jump: (await state(page)).settings.bindings.jump, listening: await page.evaluate(() => document.querySelectorAll('#menu .listening').length) };
  await press(page, 'Space');
  await press(page, 'KeyK');
  const rebound = (await state(page)).settings.bindings;
  const reboundShot = await shoot(page, outDir, `controls-rebound-${device}`);
  const reboundWordless = await checkWordless(page);
  await press(page, 'Escape');
  await press(page, 'Escape');
  const backOnTitle = (await state(page)).app;

  await press(page, 'ArrowUp');
  await startFromTitle(page);
  await page.waitForTimeout(300);
  const withK = await jumpWith(page, 'KeyK');
  const withSpace = await jumpWith(page, 'Space');
  const playingShot = await shoot(page, outDir, `controls-playing-${device}`);

  await page.reload();
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(500);
  const persisted = (await state(page)).settings.bindings;
  await startFromTitle(page);
  await page.waitForTimeout(300);
  const afterReload = await jumpWith(page, 'KeyK');

  const jumped = (rise) => rise > 0.5;
  return {
    screenshots: [defaultShot, listeningShot, reboundShot, playingShot],
    focused: [onControls, onJump],
    jumpCaps,
    dashCaps,
    spareSlots: spare,
    announced,
    bindings: { rebound, persisted },
    rise: { withK, withSpace, afterReload },
    wordless: { default: defaultWordless, rebound: reboundWordless },
    pass:
      onControls === 'Controls' &&
      opened === 'controls' &&
      onJump === 'Jump: Space' &&
      JSON.stringify(jumpCaps) === JSON.stringify(['Space', 'ArrowUp', 'KeyW', 'KeyZ']) &&
      JSON.stringify(dashCaps) === JSON.stringify(['KeyX', 'KeyJ']) &&
      spare.length === 0 &&
      fits &&
      listening === 1 &&
      announced.includes('Jump: press a key') &&
      cancelled.app === 'controls' &&
      cancelled.listening === 0 &&
      cancelled.jump[0] === 'Space' &&
      rebound.jump[0] === 'KeyK' &&
      backOnTitle === 'title' &&
      jumped(withK) &&
      !jumped(withSpace) &&
      persisted.jump[0] === 'KeyK' &&
      jumped(afterReload) &&
      defaultWordless.pass &&
      reboundWordless.pass,
  };
}
controlsRebind.title = true;

export const controlsScenarios = { 'controls-rebind': controlsRebind };
