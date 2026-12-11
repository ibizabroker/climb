import { getState, scriptInput, shoot } from './movement.mjs';
import { createRig, rectOf } from './touch.mjs';

const settle = (page, fn, label, arg) => page.waitForFunction(fn, arg, { timeout: 10_000 }).catch(() => Promise.reject(new Error(`never reached "${label}"`)));
/** The words around the caps, lead then tail, as the card says them. */
const SAYS = { dash: 'Press|to dash', glide: 'Hold jump in the air to glide' };
/** The card's parts in reading order: the live caps (or the button) sit inside the sentence, and a glide has only the sentence. */
const ORDER = {
  dash: { keys: 'power-say menu-keycap power-or menu-keycap power-say', touch: 'power-say power-button power-say' },
  glide: { keys: 'power-say', touch: 'power-say' },
};
const DRAWN_SHARE = 0.02;
const NOT_THE_WORLD_SHARE = 0.4;

/** The share of pixels that differ between two PNG crops, decoded in the page so the harness needs no image library. */
async function differingShare(page, a, b) {
  return page.evaluate(async ([first, second]) => {
    const pixels = async (png) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height);
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height).data;
    };
    const [x, y] = await Promise.all([pixels(first), pixels(second)]);
    let differing = 0;
    for (let i = 0; i < x.length; i += 4) {
      if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 100) differing += 1;
    }
    return differing / (x.length / 4);
  }, [a.toString('base64'), b.toString('base64')]);
}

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

const glideCard = (session, options) => powerCard(session, options, { power: 'glide', world: 'proving-glide', key: 'Space' });

async function powerCard(session, { outDir, device }, { power, world, key } = { power: 'dash', world: 'proving-dash', key: 'KeyX' }) {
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
      say: [...document.querySelectorAll('.power-card .power-say')].map((el) => el.textContent),
      order: [...document.querySelectorAll('.power-card .power-how > *')].map((el) => el.classList[0]).join(' '),
      buttons: document.querySelectorAll('.power-card .power-button').length,
      window: box('.power-window'),
      plate: box('.power-plate'),
      viewport: { width: innerWidth, height: innerHeight },
    };
  });
  const clip = { x: card.window.left, y: card.window.top, width: card.window.right - card.window.left, height: card.window.bottom - card.window.top };
  const first = await page.screenshot({ clip });
  await page.waitForTimeout(500);
  const second = await page.screenshot({ clip });
  const screenshot = await shoot(page, outDir, `power-card${power === 'dash' ? '' : `-${power}`}-${device}`);
  const inside = (box) => box !== null && box.left >= 0 && box.top >= 0 && box.right <= card.viewport.width && box.bottom <= card.viewport.height;

  const before = dashes(await getState(page));
  if (keyboard) await page.keyboard.press(key);
  else {
    const view = card.window;
    await page.touchscreen.tap((view.left + view.right) / 2, (view.top + view.bottom) / 2);
  }
  await settle(page, () => window.__climb.getState().app === 'playing', 'the card closing');
  const closed = await getState(page);
  const live = await page.screenshot({ clip });
  await page.waitForTimeout(500);
  const afterClose = await getState(page);
  const demoMoved = await differingShare(page, first, second);
  const notTheWorld = await differingShare(page, first, live);

  const dashed = power === 'dash' ? await dashAfterClose(session, keyboard, before) : afterClose;

  const checks = {
    pausedOnUnlock: shown.app === 'learning' && held.tick === shown.tick,
    unlocked: held.run.powers[power],
    capsAreTheLiveKeys: power === 'glide' ? card.caps.length === 0 && card.buttons === 0 : keyboard ? card.caps.join() === held.settings.bindings.dash.join() : card.caps.length === 0 && card.buttons === 1,
    sentenceShowsLiveCaps: card.say.join('|') === SAYS[power] && card.order === ORDER[power][keyboard ? 'keys' : 'touch'],
    demoDrawnAndMoving: demoMoved > DRAWN_SHARE,
    windowIsNotTheWorld: notTheWorld > NOT_THE_WORLD_SHARE,
    onScreen: inside(card.plate) && inside(card.window),
    closingPressSpent: dashes(closed) === before && dashes(afterClose) === before && closed.player.mode.kind !== 'airborne',
    resumed: afterClose.tick > closed.tick,
    afterClose: power === 'dash' ? dashes(dashed) === before + 1 : true,
  };
  return { screenshot, card, demoMoved, notTheWorld, checks, pass: Object.values(checks).every(Boolean) };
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
