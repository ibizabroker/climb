import { readFileSync } from 'node:fs';
import { getState, scriptInput, shoot, waitFor } from './movement.mjs';

const FLOOR = 35;
const LEDGE_TOP = 38;
const STEP_HZ = 120;
const SPOT_RETURN_STEPS = 3 * STEP_HZ;

const REPLAYS = new URL('../replays/', import.meta.url);
const replayText = (name) => readFileSync(new URL(`${name}.json`, REPLAYS), 'utf8');

/** The same inputs as the proving replays, as `testkit.script` segments. */
const TAKE = {
  feather: [{ steps: 18, move: 1 }, { steps: 24, jump: true }, { steps: 260 }],
  ember: [{ steps: 60, move: -1 }, { steps: 30, move: -1, jump: true }],
  wisp: [{ steps: 75, move: 1 }, { steps: 14 }, { steps: 16, jump: true }, { steps: 6 }],
  lumen: [{ steps: 120, move: 1 }, { steps: 14 }, { steps: 20, jump: true }, { steps: 30, jump: true, move: 1 }, { steps: 60 }],
};

/** One button event per change between segments, ending with every button up. */
function eventsOf(segments) {
  const events = [];
  let held = { left: false, right: false, jump: false };
  let step = 0;
  for (const { steps, move = 0, jump = false } of [...segments, { steps: 0 }]) {
    const now = { left: move === -1, right: move === 1, jump };
    for (const button of ['left', 'right', 'jump']) if (now[button] !== held[button]) events.push({ step, button, down: now[button] });
    held = now;
    step += steps;
  }
  return { events, steps: step };
}

/** Plays `segments` from the next step and resolves with the tick that step 0 ran at, once all of them ran. */
async function play(page, segments) {
  const { events, steps } = eventsOf(segments);
  const base = await scriptInput(page, events);
  await waitFor(page, (end) => window.__climb.getState().tick >= end, base + steps + 1);
  return base;
}

/** Samples the run every frame, and keeps every run event with the tick it happened on, until `stopWatching`. */
function watch(page) {
  return page.evaluate(() => {
    const samples = [];
    const events = new Map();
    let running = true;
    const sample = () => {
      if (!running) return;
      const { tick, player, run, events: recent } = window.__climb.getState();
      samples.push({ tick, pos: player.pos, mode: player.mode.kind, potion: run.potion, spots: run.potionSpots.map((s) => s.kind), seeds: run.seeds });
      for (const { tick: at, event } of recent) events.set(`${at}:${JSON.stringify(event)}`, { tick: at, ...event });
      requestAnimationFrame(sample);
    };
    window.__climbPotionWatch = () => {
      running = false;
      return { samples, events: [...events.values()].sort((a, b) => a.tick - b.tick) };
    };
    requestAnimationFrame(sample);
  });
}

const stopWatching = (page) => page.evaluate(() => window.__climbPotionWatch());

const inProvingWorld = (scenario) => async (session, options) => {
  const url = new URL(session.page.url());
  url.searchParams.set('world', 'proving-potions');
  await session.page.goto(url.href);
  await session.page.waitForFunction(() => window.__climb !== undefined);
  return scenario(session, options);
};

const ofKind = (events, kind) => events.filter((event) => event.kind === kind);
const spotIndex = (state, kind) => state.world.entities.potions.findIndex((spot) => spot.kind === kind);

async function feather({ page }, { outDir }) {
  const { tuning } = await getState(page);
  await watch(page);
  const base = await play(page, [...TAKE.feather, { steps: 160, jump: true }, { steps: 40 }]);
  const { samples, events } = await stopWatching(page);
  const screenshot = await shoot(page, outDir, 'potion-feather');
  const second = samples.filter((s) => s.tick >= base + 302);
  const apex = Math.max(...second.map((s) => s.pos.y)) - FLOOR;
  const derived = tuning.jumpVelocity ** 2 / (2 * tuning.gravity * 0.45);
  const taken = ofKind(events, 'potionTaken').map((e) => e.potion);
  return { screenshot, apex, derived, taken, pass: taken.join() === 'feather' && Math.abs(apex - derived) < 0.1 };
}

async function ember({ page }, { outDir }) {
  await watch(page);
  const base = await play(page, [...TAKE.ember, { steps: 300, move: -1 }]);
  const { samples, events } = await stopWatching(page);
  const screenshot = await shoot(page, outDir, 'potion-ember');
  const clinging = samples.filter((s) => s.tick >= base + 90 && s.mode === 'wallSlide');
  const held = clinging.length > 0 ? clinging.at(-1).tick - clinging[0].tick : 0;
  const slid = clinging.length > 0 ? clinging[0].pos.y - clinging.at(-1).pos.y : Infinity;
  const taken = ofKind(events, 'potionTaken').map((e) => e.potion);
  return { screenshot, held, slid, taken, pass: taken.join() === 'ember' && held >= 2 * STEP_HZ && slid < 0.05 };
}

async function wisp({ page }, { outDir }) {
  await watch(page);
  const base = await play(page, [...TAKE.wisp, { steps: 20, jump: true }, { steps: 6 }, { steps: 10, jump: true }, { steps: 240 }]);
  const { events } = await stopWatching(page);
  const screenshot = await shoot(page, outDir, 'potion-wisp');
  const jumps = ofKind(events, 'jumped').map((e) => e.tick - base);
  const ended = ofKind(events, 'potionEnded').map((e) => e.tick - base);
  const taken = ofKind(events, 'potionTaken').map((e) => e.potion);
  return { screenshot, jumps, ended, taken, pass: taken.join() === 'wisp' && jumps.length === 2 && ended.length === 1 && ended[0] === jumps[1] };
}

/** The ledge is shot before Lumen, while Umbo stands on it under Lumen, and after Lumen, when a jump from under it passes through. */
async function lumen({ page }, { outDir }) {
  const off = await shoot(page, outDir, 'lumen-off');
  await watch(page);
  const base = await play(page, TAKE.lumen);
  const standing = await getState(page);
  const on = await shoot(page, outDir, 'lumen-on');
  const wait = await play(page, [{ steps: 1300 }, { steps: 40, move: -1 }, { steps: 60 }, { steps: 28, move: 1 }, { steps: 20 }]);
  const under = (await getState(page)).player.pos;
  const jumpAt = await play(page, [{ steps: 40, jump: true }, { steps: 80 }]);
  const { samples, events } = await stopWatching(page);
  const after = await shoot(page, outDir, 'lumen-after');
  const apex = Math.max(...samples.filter((s) => s.tick >= jumpAt).map((s) => s.pos.y));
  const onLedge = standing.player.mode.kind === 'grounded' && standing.player.pos.y === LEDGE_TOP && standing.run.potion?.kind === 'lumen';
  const endedAt = ofKind(events, 'potionEnded')[0]?.tick;
  const ended = ofKind(events, 'potionEnded').map((e) => e.tick - base);
  const held = samples.filter((s) => endedAt !== undefined && s.tick >= endedAt && s.tick < wait + 1300);
  const stayed = held.length > 0 && held.every((s) => s.mode === 'grounded' && s.pos.y === LEDGE_TOP);
  return {
    screenshot: on,
    shots: { off, on, after },
    standing: { pos: standing.player.pos, mode: standing.player.mode.kind, potion: standing.run.potion },
    ended,
    heldSamples: held.length,
    stayed,
    under,
    apexAfter: apex,
    pass: onLedge && ended.length === 1 && stayed && under.x > 12 && under.x < 15 && apex > LEDGE_TOP,
  };
}

async function spotReturn({ page }, { outDir }) {
  const state = await getState(page);
  const index = spotIndex(state, 'wisp');
  await watch(page);
  await play(page, [...TAKE.wisp, { steps: 20, jump: true }, { steps: SPOT_RETURN_STEPS + 60 }]);
  const { samples, events } = await stopWatching(page);
  const screenshot = await shoot(page, outDir, 'potion-return');
  const ended = ofKind(events, 'potionEnded')[0]?.tick;
  const ready = samples.find((s) => ended !== undefined && s.tick > ended && s.spots[index] === 'ready')?.tick;
  const returnedAfter = ready !== undefined && ended !== undefined ? ready - ended : null;
  const frameSteps = Math.max(...samples.slice(1).map((s, i) => s.tick - samples[i].tick));
  return { screenshot, ended, ready, returnedAfter, frameSteps, pass: returnedAfter !== null && Math.abs(returnedAfter - SPOT_RETURN_STEPS) <= frameSteps };
}

async function seedDeath({ page }, { outDir }) {
  await watch(page);
  await play(page, [{ steps: 200, move: 1 }, { steps: 400 }]);
  const { events } = await stopWatching(page);
  const end = await getState(page);
  const screenshot = await shoot(page, outDir, 'potion-seed');
  const kinds = events.map((e) => e.kind).filter((k) => ['seedTaken', 'died', 'respawned'].includes(k));
  return { screenshot, kinds, seeds: end.run.seeds, phase: end.run.phase.kind, pass: kinds.join() === 'seedTaken,died,respawned' && end.run.seeds === 1 };
}

function floatBits(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

function playToEnd(page, text) {
  return page.evaluate(
    (json) =>
      new Promise((resolve) => {
        window.__climb.loadReplay(json);
        const sample = () => {
          const state = window.__climb.getState();
          if (state.replay.mode === 'playing') requestAnimationFrame(sample);
          else resolve(state.player);
        };
        requestAnimationFrame(sample);
      }),
    text,
  );
}

async function replays({ page }, { outDir, device }) {
  const goldens = JSON.parse(replayText('goldens'));
  const results = {};
  for (const kind of Object.keys(TAKE)) {
    const name = `proving-potions-${kind}`;
    const player = await playToEnd(page, replayText(name));
    const end = { x: floatBits(player.pos.x), y: floatBits(player.pos.y), vx: floatBits(player.vel.x), vy: floatBits(player.vel.y), mode: player.mode.kind };
    results[name] = Object.keys(end).filter((key) => end[key] !== goldens[name][key]);
  }
  const screenshot = await shoot(page, outDir, `potion-replays-${device}`);
  return { screenshot, drift: results, pass: Object.values(results).every((drift) => drift.length === 0) };
}

export const potionScenarios = Object.fromEntries(
  Object.entries({
    'potion-feather': feather,
    'potion-ember': ember,
    'potion-wisp': wisp,
    'potion-lumen': lumen,
    'potion-return': spotReturn,
    'potion-seed': seedDeath,
    'potion-replays': replays,
  }).map(([name, scenario]) => [name, inProvingWorld(scenario)]),
);
