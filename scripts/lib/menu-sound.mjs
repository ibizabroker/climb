import { startAudioTracking, stopAudioTracking, unlock } from './audio.mjs';
import { press, shoot } from './menus.mjs';

const MAX_RMS = 0.1;
const AUDIBLE_RMS = 0.0015;

const read = (page) => page.evaluate(() => window.__climb.audio());
const played = async (page) => (await read(page)).menuPlayed;
const centre = async (page, id) => {
  const box = await page.locator(`#menu [data-id="${id}"]`).boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
};

/** Counts since `before`, as `move`, `select`, `back`. */
const since = (before, after) => Object.fromEntries(Object.keys(after).map((k) => [k, after[k] - before[k]]));

async function menuSoundDesktop(page) {
  const [x, y] = await centre(page, 'settings');
  await page.mouse.move(x, y);
  await page.mouse.move(x + 3, y + 2);
  const beforeGesture = await read(page);
  await unlock(page, 'desktop');
  await page.waitForTimeout(400);
  const idle = await read(page);
  await startAudioTracking(page);
  const steps = [];
  const step = async (name, act, want) => {
    const before = await played(page);
    await act();
    await page.waitForTimeout(350);
    const got = since(before, await played(page));
    steps.push({ name, got, want, ok: JSON.stringify(got) === JSON.stringify({ move: 0, select: 0, back: 0, ...want }) });
  };
  await step('arrow up moves once', () => press(page, 'ArrowUp'), { move: 1 });
  await step('arrow past the top is silent', () => press(page, 'ArrowUp'), {});
  const [sx, sy] = await centre(page, 'settings');
  await step('hover onto another item, wiggling on it', async () => {
    await page.mouse.move(sx, sy);
    await page.mouse.move(sx + 4, sy + 2);
    await page.mouse.move(sx - 4, sy);
  }, { move: 1 });
  await step('click the item under the pointer selects only', async () => {
    await page.mouse.down();
    await page.mouse.up();
  }, { select: 1 });
  await step('slider nudge ticks once', () => press(page, 'ArrowLeft'), { move: 1 });
  await step('escape goes back', () => press(page, 'Escape'), { back: 1 });
  await step('arrow up then enter', async () => {
    await press(page, 'ArrowUp');
    await press(page, 'Enter');
  }, { move: 1, select: 1 });
  await step('escape goes back from New Climb', () => press(page, 'Escape'), { back: 1 });
  const seen = await stopAudioTracking(page);
  return { beforeGesture: { state: beforeGesture.state, menuPlayed: beforeGesture.menuPlayed }, idleRms: idle.rms, steps, maxRms: seen.maxRms };
}

async function menuSoundTouch(page) {
  await unlock(page, 'touch');
  await page.waitForTimeout(400);
  await startAudioTracking(page);
  const steps = [];
  for (const [name, id, want] of [
    ['tap New Climb selects only', 'new-climb', { select: 1 }],
    ['tap Back goes back only', 'back', { back: 1 }],
  ]) {
    const before = await played(page);
    const [x, y] = await centre(page, id);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(350);
    const got = since(before, await played(page));
    steps.push({ name, got, want, ok: JSON.stringify(got) === JSON.stringify({ move: 0, select: 0, back: 0, ...want }) });
  }
  const seen = await stopAudioTracking(page);
  return { steps, maxRms: seen.maxRms };
}

async function menuSound(session, { outDir, device }) {
  const { page } = session;
  await page.waitForTimeout(1200);
  const result = device === 'desktop' ? await menuSoundDesktop(page) : await menuSoundTouch(page);
  const screenshot = await shoot(page, outDir, `menu-sound-${device}`);
  const silentBefore = device !== 'desktop' || (result.beforeGesture.state === 'none' && Object.values(result.beforeGesture.menuPlayed).every((n) => n === 0));
  return {
    screenshot,
    ...result,
    pass: silentBefore && result.steps.every((s) => s.ok) && result.maxRms > AUDIBLE_RMS && result.maxRms < MAX_RMS,
  };
}
menuSound.title = true;

export const menuSoundScenarios = { 'menu-sound': menuSound };
