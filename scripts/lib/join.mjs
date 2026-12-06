import { getState, scriptInput, shoot, waitFor } from './movement.mjs';
import { scriptOf, simFinish } from './biome-1.mjs';
import { press } from './save.mjs';

const SAVE_KEY = 'climb.save.v1';
/** Where `biome-1-e-crown-upper`, about 70 s to Biome 1's gate, begins. */
const UPPER_START = 'e-crown:1';
const labels = (page) => page.evaluate(() => [...document.querySelectorAll('#menu [aria-label]')].map((el) => el.getAttribute('aria-label')));
const curtain = (page) => page.evaluate(() => Number(getComputedStyle(document.getElementById('fade')).opacity));
const params = (page) => [...new URL(page.url()).searchParams.keys()];

/** The arriving page, once it steps: the URL the crossing loaded, then Biome 2 in play. */
export async function arrival(page, mode) {
  await page.waitForURL((url) => url.searchParams.get('arrive') === mode && url.searchParams.get('world') === 'biome-2', { timeout: 15_000 });
  await page.waitForFunction(() => window.__climb?.getState().app === 'playing', null, { timeout: 15_000 });
  return getState(page);
}

/**
 * Biome 1's top lantern run played live to the gate: the screen fades out, Biome 2 boots at its spawn with the dash and
 * fades in, and the save names Biome 2's spawn. A reload offers Continue, which resumes Biome 2 there.
 */
async function joinNormal({ page }, { outDir, device, port }) {
  await page.goto(`http://localhost:${port}/`);
  await page.evaluate(() => localStorage.clear());
  const upper = await simFinish('biome-1-e-crown-upper');
  await page.goto(`http://localhost:${port}/?world=biome-1&start=${UPPER_START}&play`);
  await page.waitForFunction(() => window.__climb?.getState().player.mode.kind === 'grounded');
  await scriptInput(page, scriptOf(upper.frames));
  await page.waitForFunction(() => window.__climb.getState().app === 'crossing', null, { polling: 'raf', timeout: 120_000 });
  const crossingSave = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)) ?? 'null');
  await page.waitForTimeout(450);
  const fadingOut = await curtain(page);
  const shots = [await shoot(page, outDir, `join-fade-out-${device}`)];
  const arrived = await arrival(page, 'normal');
  const fadingIn = await curtain(page);
  shots.push(await shoot(page, outDir, `join-arrive-${device}`));
  await page.waitForTimeout(1200);
  const lifted = await curtain(page);
  shots.push(await shoot(page, outDir, `join-arrived-${device}`));
  const save = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)) ?? 'null');
  const query = params(page);
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(500);
  const title = await labels(page);
  const titleWorld = (await getState(page)).world.entities.sections[0].id;
  shots.push(await shoot(page, outDir, `join-title-${device}`));
  await press(page, 'Enter');
  await waitFor(page, () => window.__climb.getState().app === 'playing');
  const resumed = await getState(page);
  shots.push(await shoot(page, outDir, `join-continue-${device}`));
  const spawn = arrived.world.spawn;
  const checks = {
    fadesOut: fadingOut > 0.2 && fadingOut < 1,
    arrivesInBiome2: arrived.world.entities.sections[0].id === '2a-shore',
    arrivesAtSpawn: arrived.player.pos.x === spawn.x && arrived.player.pos.y === spawn.y && arrived.run.mode === 'normal',
    arrivesWithDash: arrived.run.powers.dash === true && arrived.run.powers.glide === false,
    fadesIn: fadingIn > 0 && lifted === 0,
    urlClean: !query.includes('world') && !query.includes('arrive') && !query.includes('start'),
    savedBeforeFade: crossingSave?.world === 'biome-2' && crossingSave?.lanternId === null,
    savedAtSpawn: save?.world === 'biome-2' && save?.lanternId === null && save?.steps === 0,
    titleBootsBiome2: titleWorld === '2a-shore' && title[0] === 'Continue',
    continuesInBiome2: resumed.world.entities.sections[0].id === '2a-shore' && resumed.player.pos.x === spawn.x && resumed.player.pos.y === spawn.y,
  };
  return { screenshot: shots[1], shots, crossingSave, fadingOut, fadingIn, lifted, save, query, title, checks, pass: Object.values(checks).every(Boolean) };
}

const titleOf = async (page) => {
  await page.waitForFunction(() => window.__climb?.getState().app === 'title', null, { timeout: 15_000 });
  await page.waitForTimeout(500);
  return { labels: await labels(page), world: (await getState(page)).world.entities.sections[0].id };
};

/** Quit from the pause menu, then the title it lands on. */
async function quit(page) {
  await press(page, 'Escape');
  await waitFor(page, () => window.__climb.getState().app === 'paused');
  const pause = await labels(page);
  for (let i = 0; i < pause.indexOf('Quit'); i++) await press(page, 'ArrowDown');
  await press(page, 'Enter');
  return titleOf(page);
}

/** New Climb from the title in `mode`, once Biome 1's run steps. */
async function newClimb(page, mode) {
  await page.locator('[aria-label="New climb"]').click();
  await page.locator(`[aria-label="${mode}"]`).click();
  await page.waitForFunction(() => window.__climb?.getState().app === 'playing' && window.__climb.getState().world.entities.sections[0].id === 'a-floor', null, { timeout: 15_000 });
  return getState(page);
}

/**
 * A Gamer crossing into Biome 2 while a Normal climb of Biome 1 is saved: Quit loads Biome 1's title, which offers
 * Continue to that climb, instead of Biome 2's title, which would hide it. Then the other way: with Biome 2 saved, a
 * Gamer or Normal New Climb from Biome 2's title leaves the save alone, and Quit loads Biome 2's title with Continue.
 */
async function joinQuit({ page }, { outDir, device, port }) {
  await page.goto(`http://localhost:${port}/`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`http://localhost:${port}/?world=biome-1&start=${UPPER_START}&play`);
  await page.waitForFunction(() => window.__climb?.getState().player.mode.kind === 'grounded');
  await press(page, 'Escape');
  await waitFor(page, () => window.__climb.getState().app === 'paused');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const saved = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)) ?? 'null');
  await page.goto(`http://localhost:${port}/?world=biome-2&arrive=gamer`);
  await page.waitForFunction(() => window.__climb?.getState().app === 'playing');
  const arrived = await getState(page);
  const { labels: title, world: titleWorld } = await quit(page);
  const screenshot = await shoot(page, outDir, `join-quit-title-${device}`);
  const quitUrlClean = params(page).every((key) => key !== 'world' && key !== 'arrive');

  // Biome 2's spawn save, as a Normal crossing leaves it: New Climb from its title begins Biome 1, and Quit comes back to it.
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ version: 1, world: 'biome-2', lanternId: null, y: 0, powers: { dash: true }, taken: [], steps: 0 })), SAVE_KEY);
  await page.goto(`http://localhost:${port}/`);
  const biome2Title = await titleOf(page);
  const gamer = await newClimb(page, 'Gamer');
  const afterGamer = await quit(page);
  const shots = [screenshot, await shoot(page, outDir, `join-quit-new-gamer-${device}`)];
  await page.goto(`http://localhost:${port}/`);
  await titleOf(page);
  const normal = await newClimb(page, 'Normal');
  const keptAtNormal = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)) ?? 'null');
  const afterNormal = await quit(page);
  shots.push(await shoot(page, outDir, `join-quit-new-normal-${device}`));
  const checks = {
    biome1Saved: saved?.world === 'biome-1',
    arrivedGamer: arrived.run.mode === 'gamer' && arrived.world.entities.sections[0].id === '2a-shore',
    quitToSavedWorld: titleWorld === 'a-floor' && title[0] === 'Continue',
    urlClean: quitUrlClean,
    biome2TitleContinues: biome2Title.world === '2a-shore' && biome2Title.labels[0] === 'Continue',
    newGamerInBiome1: gamer.run.mode === 'gamer',
    gamerQuitToBiome2: afterGamer.world === '2a-shore' && afterGamer.labels[0] === 'Continue',
    newNormalKeepsSave: normal.run.mode === 'normal' && keptAtNormal?.world === 'biome-2',
    normalQuitToBiome2: afterNormal.world === '2a-shore' && afterNormal.labels[0] === 'Continue',
    newUrlClean: params(page).every((key) => key !== 'new' && key !== 'world'),
  };
  return { screenshot, shots, saved, title, titleWorld, biome2Title, afterGamer, keptAtNormal, afterNormal, checks, pass: Object.values(checks).every(Boolean) };
}

joinNormal.title = true;
joinQuit.title = true;

export const joinScenarios = { 'join-normal': joinNormal, 'join-quit': joinQuit };
