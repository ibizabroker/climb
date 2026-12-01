import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';
import { timerText } from './hud.mjs';
import { getState, scriptInput, shoot, waitFor } from './movement.mjs';
import { press } from './save.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const load = async (path) => (await runnerImport(`${ROOT}${path}`, { root: ROOT, logLevel: 'error' })).module;
const replayText = (name) => readFileSync(new URL(`../replays/${name}.json`, import.meta.url), 'utf8');

const SHOT_EVERY = 50;
function floatBits(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

const endBits = (player) => ({ x: floatBits(player.pos.x), y: floatBits(player.pos.y), vx: floatBits(player.vel.x), vy: floatBits(player.vel.y), mode: player.mode.kind });

/** The replay's frames and the sim's run on the step it reaches the crown, where the page stops stepping for the end card. */
async function simFinish(name) {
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

/** Lanes 2 to 4: plays the full clear, screenshots each 50 tiles, and holds the finish to the sim's, bit for bit. */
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
function scriptOf(frames) {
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
 * Lane 5: Hardcore from the title, with the hardcore replay's inputs scheduled before the last Enter, so step 0 of the
 * script is step 0 of the run. A replay played through the debug panel keeps no best time, so this plays the same
 * inputs live: the end card must show the replay's time, and that time is the stored best.
 */
async function biomeHardcoreBest({ page }, { outDir, device, port }) {
  const expected = await simFinish('biome-1-hardcore');
  await freshTitle(page, port);
  const world = (await getState(page)).world.entities.sections.length;
  await press(page, 'Enter');
  await press(page, 'ArrowRight');
  const base = await scriptInput(page, scriptOf(expected.frames));
  await press(page, 'Enter');
  await waitFor(page, () => window.__climb.getState().app === 'playing');
  const { player } = await page.evaluate(() => new Promise((resolve) => {
    const poll = () => (window.__climb.getState().app === 'finished' ? resolve(window.__climb.getState()) : requestAnimationFrame(poll));
    requestAnimationFrame(poll);
  }));
  await page.waitForTimeout(700);
  const state = await getState(page);
  const card = await endCard(page);
  const screenshot = await shoot(page, outDir, `biome-1-hardcore-end-card-${device}`);
  const bests = JSON.parse((await page.evaluate(() => localStorage.getItem('climb.best.v1'))) ?? '{}');
  const end = endBits(player);
  const checks = {
    defaultWorldIsBiome1: world === 5,
    hardcore: state.run.mode === 'hardcore',
    sameRunAsReplay: state.run.finishedAt === expected.steps && Object.keys(end).every((key) => end[key] === expected.bits[key]),
    endCardTime: card.shown && card.time === timerText(expected.steps),
    bestMarked: card.best,
    bestStored: bests.times?.['biome-1/hardcore'] === expected.steps,
  };
  return { screenshot, base, steps: expected.steps, time: card.time, bests, end, checks, pass: Object.values(checks).every(Boolean) };
}

biomeHardcoreBest.title = true;

export const biome1Scenarios = {
  'biome-clear': biomeClear,
  'biome-hardcore-best': biomeHardcoreBest,
};
