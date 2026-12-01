import { getState, scriptInput, shoot, waitFor, waitForTick } from './movement.mjs';
import { stopWatching, watchRun } from './run.mjs';
import { playRows } from './dash.mjs';
import { rectOf } from './touch.mjs';
import { checkWordless, plantedWordCaught } from './wordless.mjs';

const SAVE_KEY = 'climb.save.v1';
const LANTERNS = 'proving-lanterns';
/** Steps of a walk right from the spawn that carry the body into the lower lantern's trigger. */
const WALK_TO_LANTERN = 75;
const NEAR = 0.05;

const stored = (page) => page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
const store = (page, text) => page.evaluate(([key, value]) => localStorage.setItem(key, value), [SAVE_KEY, text]);
const labels = (page) => page.evaluate(() => [...document.querySelectorAll('#menu [aria-label]')].map((el) => el.getAttribute('aria-label')));
const appOf = async (page) => (await getState(page)).app;
const at = (player, base) => Math.abs(player.pos.x - base.x) < NEAR && Math.abs(player.pos.y - base.y) < NEAR;

export async function press(page, key, holdMs = 40) {
  await page.keyboard.down(key);
  await page.waitForTimeout(holdMs);
  await page.keyboard.up(key);
  await page.waitForTimeout(80);
}

/** Loads the world's title screen. A reload keeps `localStorage`, as closing the tab and coming back does. */
export async function openTitle(page, world = LANTERNS) {
  const url = new URL(page.url());
  url.search = `?world=${world}`;
  await page.goto(url.href);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(500);
}

/** New Climb, then Normal or Hardcore. With a save the title opens on Continue, so New Climb is one row down. */
export const startFromTitle = async (page, mode) => {
  if ((await labels(page))[0] === 'Continue') await press(page, 'ArrowDown');
  await press(page, 'Space');
  if (mode === 'hardcore') await press(page, 'ArrowRight');
  await press(page, 'Space', 250);
  await waitFor(page, () => window.__climb.getState().app === 'playing');
};

const continueFromTitle = async (page) => {
  await press(page, 'Space', 250);
  await waitFor(page, () => window.__climb.getState().app === 'playing');
};

async function walk(page, steps, move) {
  const button = move > 0 ? 'right' : 'left';
  const base = await scriptInput(page, [{ step: 0, button, down: true }, { step: steps, button, down: false }]);
  await waitForTick(page, base + steps + 40);
}

const atRest = (page) =>
  waitFor(page, () => {
    const { player, run } = window.__climb.getState();
    return run.phase.kind === 'playing' && player.mode.kind === 'grounded' && player.vel.x === 0;
  });

async function lightLowerLantern(page) {
  await walk(page, WALK_TO_LANTERN, 1);
  await atRest(page);
}

async function continueAfterLighting({ page }, { outDir, device }) {
  await openTitle(page);
  const freshLabels = await labels(page);
  await startFromTitle(page, 'normal');
  await lightLowerLantern(page);
  const lit = await getState(page);
  const lantern = lit.world.entities.lanterns[0];
  const written = JSON.parse((await stored(page)) ?? 'null');
  await openTitle(page);
  const backLabels = await labels(page);
  const screenshot = await shoot(page, outDir, `save-continue-title-${device}`);
  await continueFromTitle(page);
  await atRest(page);
  const resumed = await getState(page);
  const checks = {
    freshHasNoContinue: !freshLabels.includes('Continue'),
    saveWritten: written?.lanternId === lantern.id && written?.world === LANTERNS,
    continueOffered: backLabels[0] === 'Continue',
    atLantern: at(resumed.player, lantern.base),
    lanternLit: resumed.run.lit === 1 && resumed.run.checkpoint === lantern.id,
  };
  return { screenshot, written, backLabels, checks, pass: Object.values(checks).every(Boolean) };
}

async function corruptSave({ page }, { outDir, device }) {
  const corrupt = [
    'not json',
    '[1]',
    '{"version":1,"world":"proving-lanterns","lanternId":"gone","y":"high","steps":1}',
    '{"version":1,"world":"proving-lanterns","lanternId":"proving-lanterns:0","y":6,"powers":7,"taken":"x","steps":-4}',
    '{"version":1,"world":"proving-dash","lanternId":"proving-lanterns:0","y":6,"powers":{},"taken":[],"steps":4}',
  ];
  const seen = [];
  for (const text of corrupt) {
    await openTitle(page);
    await store(page, text);
    await openTitle(page);
    seen.push({ text: text.slice(0, 40), app: await appOf(page), labels: await labels(page) });
  }
  const screenshot = await shoot(page, outDir, `save-corrupt-title-${device}`);
  const pass = seen.every(({ app, labels: shown }) => app === 'title' && shown.length > 0 && !shown.includes('Continue'));
  return { screenshot, seen, pass };
}

async function hardcoreWritesNothing({ page }, { outDir, device }) {
  await openTitle(page);
  await startFromTitle(page, 'hardcore');
  await lightLowerLantern(page);
  const run = (await getState(page)).run;
  const written = await stored(page);
  await openTitle(page);
  const shown = await labels(page);
  const screenshot = await shoot(page, outDir, `save-hardcore-title-${device}`);
  const checks = { hardcore: run.mode === 'hardcore', nothingLit: run.lit === 0, noSave: written === null, noContinue: !shown.includes('Continue') };
  return { screenshot, checks, pass: Object.values(checks).every(Boolean) };
}

async function pauseRestart(page) {
  await press(page, 'Escape');
  await waitFor(page, () => window.__climb.getState().app === 'paused');
  await press(page, 'ArrowDown');
  await press(page, 'Space');
  await waitFor(page, () => window.__climb.getState().app === 'playing');
  await page.waitForTimeout(500);
}

/** Normal restarts at the last lantern with no death. Hardcore restarts the run at the spawn from step 0. */
async function restartPerMode({ page }, { outDir, device }) {
  await openTitle(page);
  await startFromTitle(page, 'normal');
  await lightLowerLantern(page);
  const lantern = (await getState(page)).world.entities.lanterns[0];
  await walk(page, 30, -1);
  await atRest(page);
  const away = (await getState(page)).player.pos;
  await watchRun(page);
  await pauseRestart(page);
  const { events } = await stopWatching(page);
  const normal = await getState(page);
  await atRest(page);
  const normalShot = await shoot(page, outDir, `save-restart-normal-${device}`);

  await openTitle(page);
  await startFromTitle(page, 'hardcore');
  await walk(page, 30, 1);
  const before = await getState(page);
  await pauseRestart(page);
  const hard = await getState(page);
  const checks = {
    wasAway: Math.abs(away.x - lantern.base.x) > 0.5,
    atLastLantern: at(normal.player, lantern.base),
    noDeath: events.filter((event) => event.kind === 'died').length === 0,
    lanternStaysLit: normal.run.lit === 1,
    hardcoreWalked: before.run.step > 30 && before.player.pos.x > before.world.spawn.x + 0.5,
    hardcoreAtSpawn: at(hard.player, hard.world.spawn) && hard.run.step < before.run.step && hard.run.mode === 'hardcore',
  };
  return { screenshot: normalShot, away, events, steps: { before: before.run.step, after: hard.run.step }, checks, pass: Object.values(checks).every(Boolean) };
}

/** The dash earned in proving-dash and a lantern lit after it, then Continue on a phone shows the Dash button. */
async function dashSurvives(session, { outDir, device }) {
  const { page } = session;
  await openTitle(page, 'proving-dash');
  await startFromTitle(page, 'normal');
  await playRows(page, 14);
  await atRest(page);
  const earned = await getState(page);
  const written = JSON.parse((await stored(page)) ?? 'null');
  await openTitle(page, 'proving-dash');
  await continueFromTitle(page);
  await atRest(page);
  await page.waitForTimeout(800);
  const resumed = await getState(page);
  const lantern = resumed.world.entities.lanterns[0];
  const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const dash = touch ? await rectOf(page, 'dash') : null;
  const screenshot = await shoot(page, outDir, `save-dash-${device}`);
  const checks = {
    earnedDash: earned.run.powers.dash && earned.run.lit === 1,
    savedDash: written?.powers?.dash === true && written?.lanternId === lantern.id,
    resumedWithDash: resumed.run.powers.dash === true && at(resumed.player, lantern.base),
    dashButtonShown: touch ? dash.width > 0 : true,
  };
  return { screenshot, touch, written, checks, pass: Object.values(checks).every(Boolean) };
}

async function wordlessTitle({ page }, { outDir, device }) {
  await openTitle(page);
  const without = { labels: await labels(page), wordless: await checkWordless(page) };
  const withoutShot = await shoot(page, outDir, `save-title-without-${device}`);
  const lantern = (await getState(page)).world.entities.lanterns[0];
  await store(page, JSON.stringify({ version: 1, world: LANTERNS, lanternId: lantern.id, y: lantern.base.y, powers: { dash: false }, taken: [], steps: 100 }));
  await openTitle(page);
  const withSave = { labels: await labels(page), wordless: await checkWordless(page) };
  const withShot = await shoot(page, outDir, `save-title-with-${device}`);
  const caught = await plantedWordCaught(page);
  const checks = {
    withoutPasses: without.wordless.pass && !without.labels.includes('Continue'),
    withPasses: withSave.wordless.pass && withSave.labels.includes('Continue'),
    leverCatches: Object.values(caught).every(Boolean),
  };
  return { screenshot: [withoutShot, withShot], without, withSave, caught, checks, pass: Object.values(checks).every(Boolean) };
}

for (const scenario of [continueAfterLighting, corruptSave, hardcoreWritesNothing, restartPerMode, dashSurvives, wordlessTitle]) scenario.title = true;

export const saveScenarios = {
  'save-continue': continueAfterLighting,
  'save-corrupt': corruptSave,
  'save-hardcore': hardcoreWritesNothing,
  'save-restart': restartPerMode,
  'save-dash': dashSurvives,
  'save-title-wordless': wordlessTitle,
};
