import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { diffPngs } from './pixels.mjs';
import { getState, scriptInput } from './movement.mjs';
import { bodyScreenRectPx } from './umbo.mjs';

const SHAKE_STEPS = 54;
const GONE_STEPS = 360;
const RETURN_STEPS = 42;
const TOLERANCE = 1;
const LEDGE = 0;
const PILLAR_FIRST_ROW = 1;

/** Walk right, hop onto the ledge, and stand there. Lands about step 73. */
const HOP_ONTO_LEDGE = [
  { step: 0, button: 'right', down: true },
  { step: 6, button: 'jump', down: true },
  { step: 30, button: 'jump', down: false },
  { step: 50, button: 'right', down: false },
];

/** Walk 110 steps along the floor, then jump into the pillar's face and hold against it. */
const SLIDE_ON_PILLAR = [
  { step: 0, button: 'right', down: true },
  { step: 110, button: 'jump', down: true },
  { step: 140, button: 'jump', down: false },
];

async function open(page, port) {
  await page.goto(`http://localhost:${port}/?world=proving-crumble&play`);
  await page.waitForFunction(() => window.__climb !== undefined);
}

/** Collects every run event by tick and a sample of the player on every frame, until `stopWatching`. */
function watch(page) {
  return page.evaluate(() => {
    const events = new Map();
    const samples = new Map();
    let running = true;
    const sample = () => {
      if (!running) return;
      const state = window.__climb.getState();
      for (const { tick, event } of state.events) events.set(`${tick}:${event.kind}:${event.crumbler ?? ''}`, { tick, ...event });
      samples.set(state.tick, { mode: state.player.mode.kind, x: state.player.pos.x, y: state.player.pos.y });
      requestAnimationFrame(sample);
    };
    window.__crumbleSeen = (kind, count = 1) => [...events.values()].filter((e) => e.kind === kind).length >= count;
    window.__crumbleStop = () => {
      running = false;
      return { events: [...events.values()].sort((a, b) => a.tick - b.tick), samples: [...samples] };
    };
    requestAnimationFrame(sample);
  });
}

const stopWatching = async (page) => {
  const { events, samples } = await page.evaluate(() => window.__crumbleStop());
  return { events, samples: new Map(samples) };
};

const seen = (page, kind, count = 1, timeout = 30_000) =>
  page.waitForFunction(([kind, count]) => window.__crumbleSeen(kind, count), [kind, count], { polling: 'raf', timeout });

/** The sample of the last frame at or before `tick`. A frame can run several steps, so not every tick has one. */
const sampleBy = (samples, tick) => {
  const ticks = [...samples.keys()].filter((t) => t <= tick);
  return samples.get(Math.max(...ticks));
};

const tickOf = (events, kind, nth = 0) => events.filter((e) => e.kind === kind)[nth]?.tick;

/** Stand on the ledge, wait for it to fall, and measure the steps from the landing to the fall. */
async function fall({ page }, { port, outDir, device }) {
  await open(page, port);
  await watch(page);
  await scriptInput(page, HOP_ONTO_LEDGE);
  await seen(page, 'crumbled');
  await page.waitForTimeout(600);
  const { events, samples } = await stopWatching(page);
  const landed = tickOf(events, 'landed');
  const started = tickOf(events, 'crumbleStarted');
  const crumbled = tickOf(events, 'crumbled');
  const { world } = await getState(page);
  const ledge = world.entities.crumblers[LEDGE].rect;
  const onLedge = sampleBy(samples, crumbled - 1);
  const after = sampleBy(samples, crumbled + 25);
  const checks = {
    startedOnLanding: started === landed,
    fellAfter54: Math.abs(crumbled - landed - SHAKE_STEPS) <= TOLERANCE,
    stoodUntilThen: onLedge?.y === ledge.top && onLedge.mode === 'grounded',
    fellThrough: after !== undefined && after.y < ledge.top - 0.5,
  };
  await page.screenshot({ path: join(outDir, `crumble-fall-${device}.png`) });
  return { landed, started, crumbled, stepsToFall: crumbled - landed, checks, pass: Object.values(checks).every(Boolean) };
}

/** After the ledge falls, wait 3 seconds below it, then hop back on and stand on it. */
async function back({ page }, { port, outDir, device }) {
  await open(page, port);
  await watch(page);
  await scriptInput(page, HOP_ONTO_LEDGE);
  await seen(page, 'restored');
  const walkBack = [
    { step: 0, button: 'left', down: true },
    { step: 55, button: 'left', down: false },
    ...HOP_ONTO_LEDGE.map((event) => ({ ...event, step: event.step + 60 })),
  ];
  await scriptInput(page, walkBack);
  await seen(page, 'crumbleStarted', 2);
  const { events, samples } = await stopWatching(page);
  const crumbled = tickOf(events, 'crumbled');
  const restored = tickOf(events, 'restored');
  const second = tickOf(events, 'crumbleStarted', 1);
  const { world } = await getState(page);
  const ledge = world.entities.crumblers[LEDGE].rect;
  const standing = sampleBy(samples, second + 2);
  const checks = {
    returnedAfter360: Math.abs(restored - crumbled - GONE_STEPS) <= TOLERANCE,
    playerWasBelow: sampleBy(samples, restored - 1)?.y < ledge.bottom,
    solidAgain: standing?.y === ledge.top && standing.mode === 'grounded',
  };
  await page.screenshot({ path: join(outDir, `crumble-back-${device}.png`) });
  return { crumbled, restored, stepsGone: restored - crumbled, secondStand: second, checks, pass: Object.values(checks).every(Boolean) };
}

/** Slide down the face of the pillar of one-row crumblers. */
async function wall({ page }, { port, outDir, device }) {
  await open(page, port);
  await watch(page);
  await scriptInput(page, SLIDE_ON_PILLAR);
  await seen(page, 'crumbleStarted');
  await page.waitForTimeout(300);
  const { events } = await stopWatching(page);
  const started = events.find((e) => e.kind === 'crumbleStarted');
  const slid = tickOf(events, 'wallSlideStarted');
  const checks = {
    startedWhenTheSlideDid: slid === started.tick,
    onThePillar: started.crumbler >= PILLAR_FIRST_ROW,
    noLanding: !events.some((e) => e.kind === 'landed'),
  };
  await page.screenshot({ path: join(outDir, `crumble-wall-${device}.png`) });
  return { startedAt: started.tick, crumbler: started.crumbler, slideStarted: slid, checks, pass: Object.values(checks).every(Boolean) };
}

/** The screen box around the ledge and the floor under it, where its pieces fall. */
async function ledgeClip(page) {
  const { world, viewport, camera } = await getState(page);
  const { left, right, top } = world.entities.crumblers[LEDGE].rect;
  const screen = page.viewportSize();
  const box = bodyScreenRectPx({ x: (left + right) / 2, y: 0.5 }, { halfWidth: (right - left) / 2 + 1.5, height: top + 2.5 }, viewport, screen).at(camera.y);
  const x = Math.max(0, box.left);
  const y = Math.max(0, box.top);
  return { x, y, width: Math.min(screen.width, box.right) - x, height: Math.min(screen.height, box.bottom) - y };
}

/** Tick now, read before and after a screenshot, so the states it could have caught are known. */
async function shootAt(page, outDir, name) {
  const before = (await getState(page)).tick;
  const png = await page.screenshot({ clip: await ledgeClip(page) });
  const after = (await getState(page)).tick;
  writeFileSync(join(outDir, `${name}.png`), png);
  return { name, before, after, b64: png.toString('base64') };
}

/** One shot of each moment of a crumbler's life: rest, shaking, falling, gone, growing back, and standing again. */
async function states({ page }, { port, outDir, device }) {
  await open(page, port);
  await watch(page);
  await page.waitForTimeout(400);
  const shots = [await shootAt(page, outDir, `crumble-rest-${device}`)];
  await scriptInput(page, HOP_ONTO_LEDGE);
  await seen(page, 'crumbleStarted');
  shots.push(await shootAt(page, outDir, `crumble-shaking-${device}`));
  await seen(page, 'crumbled');
  await page.waitForTimeout(250);
  shots.push(await shootAt(page, outDir, `crumble-falling-${device}`));
  await page.waitForTimeout(1200);
  shots.push(await shootAt(page, outDir, `crumble-gone-${device}`));
  await seen(page, 'restored');
  shots.push(await shootAt(page, outDir, `crumble-growing-${device}`));
  await page.waitForTimeout(900);
  shots.push(await shootAt(page, outDir, `crumble-standing-${device}`));
  const { events } = await stopWatching(page);
  const started = tickOf(events, 'crumbleStarted');
  const crumbled = tickOf(events, 'crumbled');
  const restored = tickOf(events, 'restored');
  const [rest, shaking, falling, gone, growing, standing] = shots;
  const within = (shot, from, to) => shot.before >= from && shot.after < to;
  const caught = {
    rest: rest.after < started,
    shaking: within(shaking, started, crumbled),
    falling: within(falling, crumbled, crumbled + GONE_STEPS),
    gone: within(gone, crumbled, restored),
    growing: within(growing, restored, restored + RETURN_STEPS),
    standing: standing.before > restored + RETURN_STEPS,
  };
  const pairs = [];
  for (let i = 1; i < shots.length; i++) {
    const { changed, pixels } = await diffPngs(page, shots[i - 1].b64, shots[i].b64);
    pairs.push({ between: `${shots[i - 1].name} and ${shots[i].name}`, changedShare: changed / pixels });
  }
  const differs = pairs.every((pair) => pair.changedShare > 0.01);
  return { shots: shots.map(({ name, before, after }) => ({ name, before, after })), caught, pairs, pass: Object.values(caught).every(Boolean) && differs };
}

const clickPanel = (page, label) =>
  page.evaluate((text) => [...document.querySelectorAll('.lil-gui button')].find((b) => b.textContent === text).click(), label);

/** Records a hop onto the ledge and the fall, replays it with the button and with `loadReplay`, and compares where each ends. */
async function record({ page }, { port, outDir, device }) {
  await page.goto(`http://localhost:${port}/?world=proving-crumble&debug`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await watch(page);
  await clickPanel(page, 'Record');
  const base = await scriptInput(page, [...HOP_ONTO_LEDGE]);
  await seen(page, 'crumbled');
  await page.waitForFunction((tick) => window.__climb.getState().player.mode.kind === 'grounded' && window.__climb.getState().tick > tick, base + 200, { polling: 'raf', timeout: 30_000 });
  await clickPanel(page, 'Stop');
  const recorded = (await getState(page)).player;
  const json = await page.evaluate(() => window.__climb.lastReplay());
  const settled = (mode) => page.waitForFunction((want) => window.__climb.getState().replay.mode === want, mode, { polling: 'raf', timeout: 60_000 });
  const finalPlayer = async () => (await getState(page)).player;

  await clickPanel(page, 'Replay last');
  await settled('live');
  const replayed = await finalPlayer();
  await page.evaluate((text) => window.__climb.loadReplay(text), json);
  await settled('live');
  const loaded = await finalPlayer();
  const { events } = await stopWatching(page);
  const count = (kind) => events.filter((e) => e.kind === kind).length;
  const file = JSON.parse(json);
  const same = (player) => JSON.stringify(player) === JSON.stringify(recorded);
  const checks = {
    world: file.world === 'proving-crumble',
    crumbledOncePerPlay: count('crumbled') === 3 && count('crumbleStarted') === 3,
    replayButtonSameFinal: same(replayed),
    loadReplaySameFinal: same(loaded),
    recordedFell: recorded.pos.y < 2,
  };
  await page.screenshot({ path: join(outDir, `crumble-record-${device}.png`) });
  return { rows: file.frames.length, recordedFinal: recorded.pos, replayedFinal: replayed.pos, loadedFinal: loaded.pos, checks, pass: Object.values(checks).every(Boolean) };
}

const FLOAT = new DataView(new ArrayBuffer(8));
const bits = (value) => {
  FLOAT.setFloat64(0, value);
  return FLOAT.getBigUint64(0).toString(16).padStart(16, '0');
};

/** Plays the committed crumble replay and compares its end with the golden to the bit. */
async function replay({ page }, { port, outDir, device }) {
  const goldens = JSON.parse(readFileSync(new URL('../replays/goldens.json', import.meta.url), 'utf8'));
  const golden = goldens['proving-crumble-drop'];
  await open(page, port);
  await watch(page);
  const { player, run } = await page.evaluate(
    (json) =>
      new Promise((resolve) => {
        window.__climb.loadReplay(json);
        const sample = () => {
          const state = window.__climb.getState();
          if (state.replay.mode === 'playing') requestAnimationFrame(sample);
          else resolve({ player: state.player, run: state.run });
        };
        requestAnimationFrame(sample);
      }),
    readFileSync(new URL('../replays/proving-crumble-drop.json', import.meta.url), 'utf8'),
  );
  const { events } = await stopWatching(page);
  const end = { x: bits(player.pos.x), y: bits(player.pos.y), vx: bits(player.vel.x), vy: bits(player.vel.y), mode: player.mode.kind };
  const drift = Object.keys(end).filter((key) => end[key] !== golden[key]);
  const checks = {
    noDrift: drift.length === 0,
    ranAllSteps: run.step >= golden.steps,
    // It drops once, grows back, and shakes again under the player who climbs back on.
    cycle: ['crumbleStarted', 'crumbled', 'restored'].map((kind) => events.filter((e) => e.kind === kind).length).join() === '2,1,1',
    endsOnLedge: end.mode === 'grounded' && player.pos.y > 3.5,
  };
  await page.screenshot({ path: join(outDir, `crumble-replay-${device}.png`) });
  return { end, drift, checks, pass: Object.values(checks).every(Boolean) };
}

export const crumbleScenarios = {
  'crumble-replay': replay,
  'crumble-fall': fall,
  'crumble-back': back,
  'crumble-wall': wall,
  'crumble-states': states,
  'crumble-record': record,
};
