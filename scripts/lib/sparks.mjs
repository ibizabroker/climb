import { readFileSync } from 'node:fs';
import { rowEvents } from './dash.mjs';
import { getState, scriptInput, shoot, waitFor } from './movement.mjs';
import { openTitle, startFromTitle } from './save.mjs';
import { checkWordless } from './wordless.mjs';

const WORLD = 'proving-sparks';
const SAVE_KEY = 'climb.save.v1';
const REPLAY = JSON.parse(readFileSync(new URL('../replays/proving-sparks.json', import.meta.url), 'utf8'));
/** The replay's rows up to the landing on both sockets, and up to the respawn, of its 12. */
const TO_SOCKETS = 8;
const TO_RESPAWN = 10;
const KINDS = ['sparkTaken', 'lanternLit', 'lanternKindled', 'died', 'respawned'];
const NEAR = 0.05;

/** Collects every spark, lantern, death and respawn event from `getState().events` until `stopEvents`. */
function watchEvents(page) {
  return page.evaluate((kinds) => {
    const seen = new Map();
    let running = true;
    const sample = () => {
      if (!running) return;
      for (const { tick, event } of window.__climb.getState().events) {
        if (kinds.includes(event.kind)) seen.set(`${tick}:${event.kind}:${event.lantern ?? event.spark ?? ''}`, { tick, ...event });
      }
      requestAnimationFrame(sample);
    };
    window.__climbSparkWatch = () => {
      running = false;
      return [...seen.values()].sort((a, b) => a.tick - b.tick);
    };
    requestAnimationFrame(sample);
  }, KINDS);
}
const stopEvents = (page) => page.evaluate(() => window.__climbSparkWatch());

/** Plays rows of the replay as live input from the next step, and waits `extra` steps past the last. */
async function play(page, rows, extra = 20) {
  const { events, steps } = rowEvents(rows);
  const base = await scriptInput(page, events);
  await waitFor(page, (tick) => window.__climb.getState().tick >= tick, base + steps + extra);
}

async function walkRight(page, steps) {
  const base = await scriptInput(page, [{ step: 0, button: 'right', down: true }, { step: steps, button: 'right', down: false }]);
  await waitFor(page, (tick) => window.__climb.getState().tick >= tick, base + steps + 40);
}

const atBase = (player, base) => Math.abs(player.pos.x - base.x) < NEAR && Math.abs(player.pos.y - base.y) < NEAR;

/** The meter's spark pip: whether it shows and its glyph's colour. */
const pipOf = (page) =>
  page.evaluate(() => {
    const row = document.querySelector('.meter-spark');
    const svg = row?.querySelector('svg');
    return { shown: !!row && getComputedStyle(row).display !== 'none', color: svg ? getComputedStyle(svg).color : null, fill: svg?.getAttribute('fill') ?? null };
  });
const MINT = 'rgb(82, 255, 198)';

/**
 * Takes a spark, lands on two sockets and lights only the first, dies on thorns and comes back at it carrying the
 * second, then spends that on the other socket while the checkpoint stays.
 */
async function takeLightDieRespawn({ page }, { outDir, device }) {
  await openTitle(page, WORLD);
  await startFromTitle(page, 'normal');
  await watchEvents(page);
  const before = await pipOf(page);
  await play(page, REPLAY.frames.slice(0, TO_SOCKETS));
  const landed = await getState(page);
  const carryingNone = await pipOf(page);
  const landedShot = await shoot(page, outDir, `sparks-two-sockets-${device}`);
  await play(page, REPLAY.frames.slice(TO_SOCKETS, TO_RESPAWN), 0);
  const back = await getState(page);
  const backPip = await pipOf(page);
  const backShot = await shoot(page, outDir, `sparks-respawn-${device}`);
  await play(page, REPLAY.frames.slice(TO_RESPAWN));
  const end = await getState(page);
  const endShot = await shoot(page, outDir, `sparks-second-socket-${device}`);
  const events = await stopEvents(page);
  const [left] = back.world.entities.lanterns;
  const kinds = events.map((event) => event.kind).filter((kind) => kind !== 'lanternLit');
  const checks = {
    pipEmptyAtStart: before.shown && before.fill === 'none',
    oneSocketLit: landed.run.lit === 1 && landed.run.checkpoint === left.id && landed.run.sparks === 0,
    pipEmptyAfterSpending: carryingNone.shown && carryingNone.fill === 'none',
    order: kinds.join() === 'sparkTaken,lanternKindled,sparkTaken,died,respawned,lanternKindled',
    backAtSocket: atBase(back.player, left.base) && back.run.checkpoint === left.id,
    backCarrying: back.run.sparks === 1 && back.run.sparksTaken === 2 && back.run.lit === 1 && backPip.color === MINT,
    secondSpentCheckpointKept: end.run.lit === 2 && end.run.sparks === 0 && end.run.checkpoint === left.id,
  };
  return { screenshot: [landedShot, backShot, endShot], events, checks, pass: Object.values(checks).every(Boolean) };
}

/**
 * A carried spark and both kindled sockets survive a reload. After the replay lights both sockets, Umbo takes the third
 * spark. Continue comes back at the left socket, the checkpoint, with the right socket still lit and the spark in the pip,
 * and touching the right socket again spends nothing.
 */
async function saveKeepsSpark({ page }, { outDir, device }) {
  await openTitle(page, WORLD);
  await startFromTitle(page, 'normal');
  await play(page, REPLAY.frames);
  await walkRight(page, 110);
  const carried = await getState(page);
  const written = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)) ?? 'null');
  await openTitle(page, WORLD);
  const label = await page.evaluate(() => document.querySelector('#menu [aria-label]')?.getAttribute('aria-label'));
  await page.keyboard.press('Space');
  await waitFor(page, () => window.__climb.getState().app === 'playing');
  await page.waitForTimeout(600);
  const resumed = await getState(page);
  const pip = await pipOf(page);
  const screenshot = await shoot(page, outDir, `sparks-continue-${device}`);
  await watchEvents(page);
  await walkRight(page, 24);
  const touched = await getState(page);
  const events = await stopEvents(page);
  const [left, right] = resumed.world.entities.lanterns;
  const checks = {
    carriedBeforeReload: carried.run.sparks === 1 && carried.run.sparksTaken === 3 && carried.run.lit === 2,
    saved: written?.lanternId === left.id && written?.sparks === 1 && written?.sparkTaken?.length === 3 && written?.kindled?.length === 2,
    continueOffered: label === 'Continue',
    resumedAtSocket: atBase(resumed.player, left.base) && resumed.run.checkpoint === left.id && resumed.run.lit === 2,
    sparkKept: resumed.run.sparks === 1 && resumed.run.sparksTaken === 3,
    pipMint: pip.shown && pip.color === MINT && pip.fill === 'currentColor',
    touchedRight: touched.player.pos.x >= right.base.x - 0.5,
    touchSpendsNothing: touched.run.sparks === 1 && touched.run.lit === 2 && !events.some((event) => event.kind === 'lanternKindled'),
  };
  return { screenshot, written, pip, events, touchedAt: touched.player.pos, checks, pass: Object.values(checks).every(Boolean) };
}

/** A gamer run walks through a spark and lands on both sockets, and takes and lights nothing. It shows no pip. */
async function gamerInert({ page }, { outDir, device }) {
  await openTitle(page, WORLD);
  await startFromTitle(page, 'gamer');
  await watchEvents(page);
  await play(page, REPLAY.frames.slice(0, TO_SOCKETS));
  const state = await getState(page);
  const events = await stopEvents(page);
  const pip = await pipOf(page);
  const screenshot = await shoot(page, outDir, `sparks-gamer-${device}`);
  const [left] = state.world.entities.lanterns;
  const checks = {
    gamer: state.run.mode === 'gamer',
    onSockets: Math.abs(state.player.pos.y - left.base.y) < NEAR,
    nothingTaken: state.run.sparks === 0 && state.run.sparksTaken === 0 && state.run.lit === 0,
    noEvents: events.length === 0,
    noPip: !pip.shown,
  };
  return { screenshot, checks, pass: Object.values(checks).every(Boolean) };
}

/** The meter with its spark pip, empty and carried, shows no letter. */
async function wordlessPip({ page }, { outDir, device }) {
  await openTitle(page, WORLD);
  await startFromTitle(page, 'normal');
  const empty = await checkWordless(page, '#meter');
  await play(page, REPLAY.frames.slice(0, 4));
  const carrying = await checkWordless(page, '#meter');
  const pip = await pipOf(page);
  const screenshot = await shoot(page, outDir, `sparks-pip-${device}`);
  const checks = { emptyWordless: empty.pass, carryingWordless: carrying.pass, pipMint: pip.color === MINT };
  return { screenshot, empty, carrying, checks, pass: Object.values(checks).every(Boolean) };
}

for (const scenario of [takeLightDieRespawn, saveKeepsSpark, gamerInert, wordlessPip]) scenario.title = true;

export const sparkScenarios = {
  'sparks-take-light': takeLightDieRespawn,
  'sparks-save': saveKeepsSpark,
  'sparks-gamer': gamerInert,
  'sparks-wordless': wordlessPip,
};
