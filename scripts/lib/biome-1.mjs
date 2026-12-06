import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';
import { unlock } from './audio.mjs';
import { timerText } from './hud.mjs';
import { getState, isInsideSolid, scriptInput, shoot, waitFor } from './movement.mjs';
import { press } from './save.mjs';
import { fuzzScript } from './tower.mjs';
import { checkWordless } from './wordless.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const load = async (path) => (await runnerImport(`${ROOT}${path}`, { root: ROOT, logLevel: 'error' })).module;
const replayText = (name) => readFileSync(new URL(`../replays/${name}.json`, import.meta.url), 'utf8');

const STEP_HZ = 120;
const SHOT_EVERY = 50;
const FUZZ_STEPS = 5 * 60 * STEP_HZ;
const MAX_VOICES = 16;
/** The menus, the HUD and the cards: everything on screen that is not the world. */
const UI = '#menu, .menu-pause, #meter, .card';

function floatBits(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

const endBits = (player) => ({ x: floatBits(player.pos.x), y: floatBits(player.pos.y), vx: floatBits(player.vel.x), vy: floatBits(player.vel.y), mode: player.mode.kind });

/** The replay's frames and the sim's run on the step it reaches the crown, where the page stops stepping for the end card. */
export async function simFinish(name) {
  const [{ parseReplay }, { playReplay }, { worldNamed }] = await Promise.all([
    load('src/debug/replay-json.ts'),
    load('src/sim/replay.ts'),
    load('src/game/worlds.ts'),
  ]);
  const { replay, world } = parseReplay(replayText(name), worldNamed);
  const finished = playReplay(replay, world).find((run) => run.finishedAt !== null);
  if (!finished) throw new Error(`${name} never reaches the crown`);
  return { frames: replay.frames, steps: finished.finishedAt, bits: endBits(finished.player), top: world.height };
}

const endCard = (page) =>
  page.evaluate(() => {
    const card = document.querySelector('.card-end');
    return {
      shown: card !== null && !card.hidden && getComputedStyle(card).display !== 'none',
      time: card?.querySelector('.card-time')?.textContent ?? '',
      best: card?.querySelector('.card-best') !== null,
      dots: card?.querySelectorAll('.card-dot').length ?? 0,
    };
  });

/** Samples every frame until the climb ends: whether the body ever left the camera's view, and the events seen. */
function watchClimb(page) {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const events = new Map();
        const outOfView = [];
        let frames = 0;
        const sample = () => {
          const { player, camera, viewport, body, events: recent, tick, app, replay } = window.__climb.getState();
          frames++;
          for (const { tick: at, event } of recent) events.set(`${at}:${event.kind}`, event.kind);
          const half = viewport.visibleHeight / 2;
          if (player.pos.y < camera.y - half || player.pos.y + body.height > camera.y + half) outOfView.push({ tick, feet: player.pos.y, camera: camera.y });
          if (app !== 'finished' && (replay.mode === 'playing' || app === 'playing')) requestAnimationFrame(sample);
          else resolve({ player, frames, outOfView, events: [...events.values()] });
        };
        requestAnimationFrame(sample);
      }),
  );
}

/** plays the full clear, screenshots each 50 tiles, and holds the finish to the sim's, bit for bit. */
async function biomeClear({ page }, { outDir, device, port }) {
  await page.goto(`http://localhost:${port}/?world=biome-1`);
  await page.waitForFunction(() => window.__climb !== undefined);
  const expected = await simFinish('biome-1-clear');
  await page.evaluate((json) => window.__climb.loadReplay(json), replayText('biome-1-clear'));
  const done = watchClimb(page);
  const shots = [];
  for (let height = 0; height < expected.top; height += SHOT_EVERY) {
    await page.waitForFunction((y) => window.__climb.getState().player.pos.y >= y, height, { polling: 'raf', timeout: 120_000 });
    shots.push(await shoot(page, outDir, `biome-1-${String(height).padStart(3, '0')}-${device}`));
  }
  const { player, frames, outOfView, events } = await done;
  await page.waitForTimeout(700);
  shots.push(await shoot(page, outDir, `biome-1-end-card-${device}`));
  const card = await endCard(page);
  const end = endBits(player);
  const count = (kind) => events.filter((k) => k === kind).length;
  const checks = {
    atGolden: Object.keys(end).every((key) => end[key] === expected.bits[key]),
    noDeath: count('died') === 0,
    finishedOnce: count('biomeFinished') === 1,
    neverOutOfView: outOfView.length === 0 && frames > 0,
    endCardTime: card.shown && card.time === timerText(expected.steps),
  };
  return { screenshot: shots.at(-1), shots, end, steps: expected.steps, card, frames, outOfView: outOfView.slice(0, 5), checks, pass: Object.values(checks).every(Boolean) };
}

/**
 * Replay frames as scripted button changes. A press needs the button up the step before, which every frame the route
 * tool writes keeps, and a frame that breaks it throws rather than playing a different run.
 */
export function scriptOf(frames) {
  const held = { left: false, right: false, jump: false, dash: false };
  const events = [];
  frames.forEach((f, step) => {
    const unpressable = (pressed, down, wasDown) => (pressed && wasDown) || (down && !wasDown && !pressed);
    if (unpressable(f.jumpPressed, f.jumpHeld, held.jump) || unpressable(f.dashPressed, f.dashHeld, held.dash)) throw new Error(`step ${step}: a press the keys cannot make`);
    const want = { left: f.move < 0, right: f.move > 0, jump: f.jumpHeld, dash: f.dashHeld };
    for (const button of Object.keys(held)) {
      if (want[button] !== held[button]) events.push({ step, button, down: want[button] });
      held[button] = want[button];
    }
  });
  return events;
}

/** A fresh profile on the page a player opens, with no world named: the title screen. */
async function freshTitle(page, port) {
  await page.goto(`http://localhost:${port}/`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(500);
}

/**
 * Gamer from the title, with the gamer replay's inputs scheduled before the last Enter, so step 0 of the
 * script is step 0 of the run. A replay played through the debug panel keeps no best time, so this plays the same
 * inputs live: Biome 1's time is stored as its best, and the gate fades into a Gamer run of Biome 2 with its own clock.
 */
async function biomeGamerBest({ page }, { outDir, device, port }) {
  const expected = await simFinish('biome-1-gamer');
  await freshTitle(page, port);
  const world = (await getState(page)).world.entities.sections.length;
  await press(page, 'Enter');
  await press(page, 'ArrowRight');
  const base = await scriptInput(page, scriptOf(expected.frames));
  await press(page, 'Enter');
  await waitFor(page, () => window.__climb.getState().app === 'playing');
  const { player, run } = await page.evaluate(() => new Promise((resolve) => {
    const poll = () => (window.__climb.getState().app === 'crossing' ? resolve(window.__climb.getState()) : requestAnimationFrame(poll));
    requestAnimationFrame(poll);
  }));
  const bests = JSON.parse((await page.evaluate(() => localStorage.getItem('climb.best.v1'))) ?? '{}');
  const crossing = await shoot(page, outDir, `biome-1-gamer-crossing-${device}`);
  await page.waitForURL((url) => url.searchParams.get('arrive') === 'gamer', { timeout: 15_000 });
  await page.waitForFunction(() => window.__climb?.getState().app === 'playing', null, { timeout: 15_000 });
  await page.waitForTimeout(1200);
  const arrived = await getState(page);
  const screenshot = await shoot(page, outDir, `biome-1-gamer-arrived-${device}`);
  const end = endBits(player);
  const checks = {
    defaultWorldIsBiome1: world === 5,
    gamer: run.mode === 'gamer',
    sameRunAsReplay: run.finishedAt === expected.steps && Object.keys(end).every((key) => end[key] === expected.bits[key]),
    bestStored: bests.times?.['biome-1/gamer'] === expected.steps,
    crossesIntoBiome2: arrived.world.entities.sections[0].id === '2a-shore' && arrived.run.mode === 'gamer',
    clockPerWorld: arrived.run.step < STEP_HZ * 3,
  };
  return { screenshot, shots: [crossing, screenshot], base, steps: expected.steps, time: timerText(expected.steps), bests, end, checks, pass: Object.values(checks).every(Boolean) };
}

/** a fresh profile starts Normal, lights the first lantern, reloads, and continues there. */
async function biomeContinue({ page }, { outDir, device, port }) {
  await freshTitle(page, port);
  const freshLabels = await page.evaluate(() => [...document.querySelectorAll('#menu [aria-label]')].map((el) => el.getAttribute('aria-label')));
  await press(page, 'Enter');
  await press(page, 'Enter');
  await waitFor(page, () => window.__climb.getState().app === 'playing');
  await scriptInput(page, [{ step: 0, button: 'right', down: true }, { step: 40, button: 'right', down: false }]);
  await waitFor(page, () => window.__climb.getState().run.checkpoint !== null);
  const lit = await getState(page);
  const lantern = lit.world.entities.lanterns.find((l) => l.id === lit.run.checkpoint);
  await page.reload();
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(500);
  const labels = await page.evaluate(() => [...document.querySelectorAll('#menu [aria-label]')].map((el) => el.getAttribute('aria-label')));
  await press(page, 'Enter');
  await waitFor(page, () => window.__climb.getState().app === 'playing');
  const resumed = await getState(page);
  const screenshot = await shoot(page, outDir, `biome-1-continue-${device}`);
  const checks = {
    freshHasNoContinue: !freshLabels.includes('Continue'),
    litFirstLantern: lantern?.id === lit.world.entities.lanterns[0].id,
    continueOffered: labels[0] === 'Continue',
    resumedAtLantern: resumed.run.checkpoint === lantern?.id && resumed.player.pos.x === lantern.base.x && resumed.player.pos.y === lantern.base.y,
  };
  return { screenshot, lantern: lantern?.id, labels, resumed: resumed.player.pos, checks, pass: Object.values(checks).every(Boolean) };
}

/** five minutes of seeded random input from the spawn, sampled every frame for a body inside rock and the voice count. */
async function biomeFuzz({ page, consoleErrors }, { outDir, device, port }) {
  await page.goto(`http://localhost:${port}/?world=biome-1`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await unlock(page, device);
  const { body, world } = await getState(page);
  await page.evaluate(() => {
    const seen = { samples: [], maxVoices: 0 };
    const sample = () => {
      const { tick, player } = window.__climb.getState();
      seen.samples.push({ tick, pos: player.pos, mode: player.mode.kind });
      seen.maxVoices = Math.max(seen.maxVoices, window.__climb.audio().voices);
      if (!window.__climbFuzzDone) requestAnimationFrame(sample);
    };
    window.__climbFuzz = seen;
    requestAnimationFrame(sample);
  });
  const base = await scriptInput(page, fuzzScript(15, FUZZ_STEPS));
  await page.waitForFunction((end) => window.__climb.getState().tick > end, base + FUZZ_STEPS, { polling: 1000, timeout: 2 * FUZZ_STEPS * (1000 / STEP_HZ) });
  const { samples, maxVoices } = await page.evaluate(() => {
    window.__climbFuzzDone = true;
    return window.__climbFuzz;
  });
  const inside = samples.filter((s) => s.mode !== 'dead' && isInsideSolid(s.pos, body, world.solids));
  const screenshot = await shoot(page, outDir, `biome-1-fuzz-${device}`);
  const checks = { noConsoleErrors: consoleErrors.length === 0, neverInsideRock: inside.length === 0 && samples.length > 0, voicesUnder16: maxVoices < MAX_VOICES };
  return { screenshot, frames: samples.length, highest: Math.max(...samples.map((s) => s.pos.y)), maxVoices, firstInside: inside[0] ?? null, checks, pass: Object.values(checks).every(Boolean) };
}

/** no letter on the title, in play, at pause, in settings, or on the end card of Biome 1. */
async function biomeWordless({ page }, { outDir, device, port }) {
  await freshTitle(page, port);
  const seen = { title: await checkWordless(page, UI) };
  const shots = [await shoot(page, outDir, `biome-1-wordless-title-${device}`)];
  await press(page, 'Enter');
  await press(page, 'Enter');
  await waitFor(page, () => window.__climb.getState().app === 'playing');
  await page.waitForTimeout(3200);
  seen.play = await checkWordless(page, UI);
  await press(page, 'Escape');
  await waitFor(page, () => window.__climb.getState().app === 'paused');
  seen.pause = await checkWordless(page, UI);
  shots.push(await shoot(page, outDir, `biome-1-wordless-pause-${device}`));
  await press(page, 'Escape');
  await waitFor(page, () => window.__climb.getState().app === 'playing');
  await page.goto(`http://localhost:${port}/`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(500);
  const labels = await page.evaluate(() => [...document.querySelectorAll('#menu [aria-label]')].map((el) => el.getAttribute('aria-label')));
  for (let i = 0; i < labels.indexOf('Settings'); i++) await press(page, 'ArrowDown');
  await press(page, 'Enter');
  await waitFor(page, () => window.__climb.getState().app === 'settings');
  seen.settings = await checkWordless(page, UI);
  shots.push(await shoot(page, outDir, `biome-1-wordless-settings-${device}`));
  await page.goto(`http://localhost:${port}/?world=biome-1&play`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.evaluate((json) => window.__climb.loadReplay(json), replayText('biome-1-e-crown-clear'));
  await page.waitForFunction(() => window.__climb.getState().app === 'finished', null, { polling: 'raf', timeout: 120_000 });
  await page.waitForTimeout(700);
  seen.endCard = await checkWordless(page, UI);
  shots.push(await shoot(page, outDir, `biome-1-wordless-end-card-${device}`));
  const checks = Object.fromEntries(Object.entries(seen).map(([where, result]) => [where, result.pass]));
  return { screenshot: shots.at(-1), shots, words: Object.values(seen).flatMap((r) => r.words ?? []), checks, pass: Object.values(checks).every(Boolean) };
}

for (const scenario of [biomeGamerBest, biomeContinue, biomeWordless]) scenario.title = true;

export const biome1Scenarios = {
  'biome-clear': biomeClear,
  'biome-gamer-best': biomeGamerBest,
  'biome-continue': biomeContinue,
  'biome-fuzz': biomeFuzz,
  'biome-wordless': biomeWordless,
};
