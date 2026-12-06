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

/**
 * A Gamer crossing into Biome 2 while a Normal climb of Biome 1 is saved: Quit loads Biome 1's title, which offers
 * Continue to that climb, instead of Biome 2's title, which would hide it.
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
  await press(page, 'Escape');
  await waitFor(page, () => window.__climb.getState().app === 'paused');
  const pause = await labels(page);
  for (let i = 0; i < pause.indexOf('Quit'); i++) await press(page, 'ArrowDown');
  await press(page, 'Enter');
  await page.waitForFunction(() => window.__climb?.getState().app === 'title', null, { timeout: 15_000 });
  await page.waitForTimeout(500);
  const title = await labels(page);
  const titleWorld = (await getState(page)).world.entities.sections[0].id;
  const screenshot = await shoot(page, outDir, `join-quit-title-${device}`);
  const checks = {
    biome1Saved: saved?.world === 'biome-1',
    arrivedGamer: arrived.run.mode === 'gamer' && arrived.world.entities.sections[0].id === '2a-shore',
    quitToSavedWorld: titleWorld === 'a-floor' && title[0] === 'Continue',
    urlClean: params(page).every((key) => key !== 'world' && key !== 'arrive'),
  };
  return { screenshot, saved, pause, title, titleWorld, checks, pass: Object.values(checks).every(Boolean) };
}

joinNormal.title = true;
joinQuit.title = true;

export const joinScenarios = { 'join-normal': joinNormal, 'join-quit': joinQuit };
