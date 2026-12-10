import { getState, scriptInput, shoot } from './movement.mjs';
import { createRig, rectOf } from './touch.mjs';
import { checkWordless } from './wordless.mjs';

const settle = (page, fn, label, arg) => page.waitForFunction(fn, arg, { timeout: 10_000 }).catch(() => Promise.reject(new Error(`never reached "${label}"`)));
const dashes = (state) => state.events.filter(({ event }) => event.kind === 'dashed').length;

/** Opens the proving world with the ability card on, which scenarios leave off so a scripted climb keeps stepping. */
async function openWithCard(page, world) {
  const url = new URL(page.url());
  url.searchParams.delete('nocard');
  url.searchParams.set('card', '');
  url.searchParams.set('world', world);
  await page.goto(url.href);
  await settle(page, () => window.__climb !== undefined && window.__climb.getState().player.mode.kind === 'grounded', 'the proving world');
}

/** Walks left into the dash shrine, with real keys on a keyboard and the script's stick on a phone. */
async function takeShrine(page, keyboard) {
  if (keyboard) await page.keyboard.down('ArrowLeft');
  else await scriptInput(page, [{ step: 0, button: 'left', down: true }]);
  await settle(page, () => window.__climb.getState().app === 'learning', 'the card opening');
  if (keyboard) await page.keyboard.up('ArrowLeft');
  else await scriptInput(page, [{ step: 0, button: 'left', down: false }]);
}

const glideCard = (session, options) => powerCard(session, options, { power: 'glide', world: 'proving-glide', key: 'Space', caps: 'Space,ArrowUp' });

async function powerCard(session, { outDir, device }, { power, world, key, caps } = { power: 'dash', world: 'proving-dash', key: 'KeyX', caps: null }) {
  const { page } = session;
  const keyboard = device === 'desktop';
  await openWithCard(page, world);
  await takeShrine(page, keyboard);
  const shown = await getState(page);
  await page.waitForTimeout(700);
  const held = await getState(page);
  const card = await page.evaluate(() => {
    const box = (selector) => {
      const el = document.querySelector(selector);
      const r = el?.getBoundingClientRect();
      return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
    };
    return {
      caps: [...document.querySelectorAll('.power-card .menu-keycap')].map((cap) => cap.dataset.code),
      buttons: document.querySelectorAll('.power-card .power-button').length,
      light: box('.power-light'),
      plate: box('.power-plate'),
      viewport: { width: innerWidth, height: innerHeight },
    };
  });
  const wordless = await checkWordless(page);
  const screenshot = await shoot(page, outDir, `power-card${power === 'dash' ? '' : `-${power}`}-${device}`);
  const inside = (box) => box !== null && box.left >= 0 && box.top >= 0 && box.right <= card.viewport.width && box.bottom <= card.viewport.height;

  const before = dashes(await getState(page));
  if (keyboard) await page.keyboard.press(key);
  else {
    const light = card.light;
    await page.touchscreen.tap((light.left + light.right) / 2, (light.top + light.bottom) / 2);
  }
  await settle(page, () => window.__climb.getState().app === 'playing', 'the card closing');
  const closed = await getState(page);
  await page.waitForTimeout(500);
  const afterClose = await getState(page);

  const dashed = power === 'dash' ? await dashAfterClose(session, keyboard, before) : afterClose;

  const checks = {
    pausedOnUnlock: shown.app === 'learning' && held.tick === shown.tick,
    unlocked: held.run.powers[power],
    capsAreTheLiveKeys: keyboard ? card.caps.join() === (caps ?? held.settings.bindings.dash.slice(0, 2).join()) : card.caps.length === 0 && card.buttons === 1,
    wordless: wordless.pass && wordless.checked > 3,
    onScreen: inside(card.plate) && card.light !== null,
    closingPressSpent: dashes(closed) === before && dashes(afterClose) === before && closed.player.mode.kind !== 'airborne',
    resumed: afterClose.tick > closed.tick,
    afterClose: power === 'dash' ? dashes(dashed) === before + 1 : true,
  };
  return { screenshot, card, wordless, checks, pass: Object.values(checks).every(Boolean) };
}


/** Presses dash again, with the key or the on-screen button, and waits for the sim to log the dash. */
async function dashAfterClose(session, keyboard, before) {
  const { page } = session;
  if (keyboard) await page.keyboard.press('KeyX');
  else {
    const dash = await rectOf(page, 'dash');
    const rig = createRig(session);
    await rig.down(2, { x: (dash.left + dash.right) / 2, y: (dash.top + dash.bottom) / 2 });
    await rig.up(2);
  }
  await settle(page, (count) => window.__climb.getState().events.filter(({ event }) => event.kind === 'dashed').length > count, 'the dash', before);
  return getState(page);
}

export const powerCardScenarios = { 'power-card': powerCard, 'power-card-glide': glideCard };
