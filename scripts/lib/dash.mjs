import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getState, scriptInput, shoot, startTracking, stopTracking, waitFor } from './movement.mjs';
import { eventsOf, loadReaches, stopOverlap, watchOverlap } from './reach.mjs';
import { createRig, rectOf, stickPoints } from './touch.mjs';
import { bodyScreenRectPx, freezeClock, shootPlayer, until } from './umbo.mjs';

const REPLAYS = new URL('../replays/', import.meta.url);
const PROVING = JSON.parse(readFileSync(new URL('proving-dash.json', REPLAYS), 'utf8'));
const GOLDEN = JSON.parse(readFileSync(new URL('goldens.json', REPLAYS), 'utf8'))['proving-dash'];
/** The right wall's left face, less the body's half width. */
const AGAINST_RIGHT_WALL = 17 - 0.375;
const FAR_LEDGE = { left: 14, top: 6 };
const TRAIL_TOLERANCE_TILES = 0.1;
const STEP_HZ = 120;
/**
 * The harness clock fires a frame every 16 ms, and each runs one or two 120 Hz steps, so the ticks a frame ends on
 * repeat every 25 frames, 48 steps. Pressing so the dash's last step ends a frame lets that frame show it.
 */
const FRAME_GRID_MS = 16;
const CLOCK_PERIOD_STEPS = 48;

/** Like `until`, but advances the clock one frame at a time, so no frame goes unread. */
async function untilEachFrame(page, predicate, label, maxFrames = 900) {
  for (let i = 0; i < maxFrames; i++) {
    await page.clock.runFor(FRAME_GRID_MS);
    const state = await getState(page);
    if (predicate(state.player, state)) return state;
  }
  throw new Error(`never reached "${label}"`);
}

function floatBits(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

async function openProving(page) {
  const url = new URL(page.url());
  url.searchParams.set('world', 'proving-dash');
  await page.goto(url.href);
  await page.waitForFunction(() => window.__climb !== undefined && window.__climb.getState().player.mode.kind === 'grounded');
}

/** One scripted event per change of a button between the run-length rows of a version 2 replay, from step 0. */
export function rowEvents(rows) {
  const events = [];
  let held = { left: false, right: false, jump: false, dash: false };
  let step = 0;
  for (const [count, move, jumpHeld, , dashHeld] of rows) {
    const now = { left: move === -1, right: move === 1, jump: jumpHeld === 1, dash: dashHeld === 1 };
    for (const button of Object.keys(now)) if (now[button] !== held[button]) events.push({ step, button, down: now[button] });
    held = now;
    step += count;
  }
  for (const button of Object.keys(held)) if (held[button]) events.push({ step, button, down: false });
  return { events, steps: step };
}

/** Plays the first `rowCount` rows of proving-dash.json as live input, and resolves with the state after its last step. */
export async function playRows(page, rowCount) {
  const { events, steps } = rowEvents(PROVING.frames.slice(0, rowCount));
  await startTracking(page);
  const base = await scriptInput(page, events);
  await waitFor(page, (tick) => window.__climb.getState().tick >= tick, base + steps);
  const samples = await stopTracking(page);
  return { state: await getState(page), samples, base, steps };
}

const dashEvents = (state) => state.events.filter(({ event }) => event.kind === 'dashed');

async function dashLocked({ page }, { outDir, device }) {
  await openProving(page);
  await startTracking(page);
  const { tick } = await getState(page);
  await page.keyboard.press('KeyX');
  await scriptInput(page, [{ step: 0, button: 'dash', down: true }, { step: 2, button: 'dash', down: false }]);
  await waitFor(page, (after) => window.__climb.getState().tick >= after, tick + 60);
  const samples = await stopTracking(page);
  const state = await getState(page);
  const screenshot = await shoot(page, outDir, `dash-locked-${device}`);
  const dashed = samples.some((sample) => sample.mode.kind === 'dash');
  return { screenshot, dashed, dashEvents: dashEvents(state).length, powers: state.run.powers, pass: !dashed && dashEvents(state).length === 0 && !state.run.powers.dash };
}

/** Steps for the spore's flight into Umbo and its bloom, 1.15 s, with time to spare, so the landing shows the shrine dimmed. */
const SPORE_STEPS = 1.5 * STEP_HZ;

/**
 * On a clock the harness owns, a hop left from the spawn that turns back right in the air carries Umbo through the
 * shrine's bell cap, the drawn shrine above the tiles at its base, and lands him right of it, never touching those
 * tiles. Screenshots Umbo deepest in the cap and after the landing.
 */
async function shrineCap({ page }, { outDir, device }) {
  await openProving(page);
  await freezeClock(page);
  const { world, body } = await getState(page);
  const shrine = world.entities.shrines.find((s) => s.kind === 'power');
  const { powerShrine: reach, baseTiles } = await loadReaches();
  const cap = { left: reach.left, bottom: baseTiles.top, right: reach.right, top: reach.top };
  await watchOverlap(page, shrine.base, { cap, baseTiles });
  await scriptInput(page, eventsOf([{ steps: 2, move: -1 }, { steps: 40, move: -1, jump: true }, { steps: 40, move: 1 }]).events);
  const at = (p) => ({ x: p.pos.x - shrine.base.x, y: p.pos.y - shrine.base.y });
  const inCap = await until(page, (p) => at(p).x - body.halfWidth < 0.25 && at(p).y + body.height > cap.bottom && at(p).y < cap.top, 'deep in the cap');
  const through = await shoot(page, outDir, `shrine-cap-through-${device}`);
  const landed = await until(page, (p, s) => s.tick > inCap.tick && p.mode.kind === 'grounded' && p.vel.x === 0, 'standing still');
  const { player, run } = await until(page, (_, s) => s.tick >= landed.tick + SPORE_STEPS, 'the spore in Umbo');
  const touched = await stopOverlap(page);
  const screenshot = await shoot(page, outDir, `shrine-cap-landed-${device}`);
  return {
    screenshot,
    through,
    touched,
    deepest: at(inCap.player),
    landed: { ...at(player), mode: player.mode.kind },
    powers: run.powers,
    pass: touched.cap && !touched.baseTiles && player.mode.kind === 'grounded' && at(player).x > 1 && run.powers.dash,
  };
}

/** Mean RGB of the screenshot inside a world rectangle, `from` to `to` in tiles. */
async function meanIn(page, png, state, from, to) {
  const screen = page.viewportSize();
  const box = bodyScreenRectPx({ x: (from.x + to.x) / 2, y: from.y }, { halfWidth: (to.x - from.x) / 2, height: to.y - from.y }, state.viewport, screen).at(state.camera.y);
  return page.evaluate(
    async ({ b64, box }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${b64}`;
      await image.decode();
      const scale = image.width / innerWidth;
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const [x, y] = [Math.round(box.left * scale), Math.round(box.top * scale)];
      const [w, h] = [Math.max(1, Math.round((box.right - box.left) * scale)), Math.max(1, Math.round((box.bottom - box.top) * scale))];
      const { data } = ctx.getImageData(x, y, w, h);
      const sum = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += data[i + c];
      return sum.map((s) => s / (data.length / 4));
    },
    { b64: png.toString('base64'), box },
  );
}

const press = (page, button, down) => scriptInput(page, [{ step: 0, button, down }]);

/**
 * Takes the shrine, walks back right, and dashes from a standstill on a clock the harness owns. It saves the unlock,
 * the dash mid-flight with its trail, and Umbo's dash pose, and measures the dash's length and the trail's light.
 */
async function dashTrail({ page }, { outDir, device }) {
  await openProving(page);
  await freezeClock(page);
  const { tuning } = await getState(page);
  await press(page, 'left', true);
  const unlocked = await until(page, (_, s) => s.run.powers.dash, 'the shrine');
  await press(page, 'left', false);
  const sporeAt = await until(page, (_, s) => s.tick >= unlocked.tick + 60, 'the spore on its way');
  const shrineShot = await shoot(page, outDir, `dash-shrine-${device}`);
  await press(page, 'right', true);
  await until(page, (p) => p.pos.x >= 3, 'back right');
  await press(page, 'right', false);
  const still = await until(page, (p, s) => p.vel.x === 0 && s.tick >= sporeAt.tick + 120, 'standing still');
  const before = await page.screenshot();
  const dashSteps = Math.ceil((tuning.dashMs / 1000) * STEP_HZ - 1e-9);
  const ends = new Set();
  let frames = 0;
  const { tick: base } = await untilEachFrame(page, (_, s) => ends.add(s.tick % CLOCK_PERIOD_STEPS) && ++frames > 30, 'a clock period');
  const step = [0, 1].find((s) => ends.has((base + s + dashSteps) % CLOCK_PERIOD_STEPS)) ?? 0;
  await scriptInput(page, [{ step, button: 'dash', down: true }]);
  const mid = await untilEachFrame(page, (p) => p.mode.kind === 'dash' && p.mode.steps >= 14, 'mid-dash');
  const midPng = await page.screenshot({ path: join(outDir, `dash-trail-${device}.png`) });
  await shootPlayer(page, join(outDir, `dash-pose-${device}.png`));
  const end = await untilEachFrame(page, (p) => p.mode.kind !== 'dash', 'the end of the dash');
  await press(page, 'dash', false);

  const y = still.player.pos.y;
  const behind = [{ x: still.player.pos.x + 0.6, y }, { x: mid.player.pos.x - 0.5, y: y + 0.9 }];
  const [beforeRgb, midRgb] = await Promise.all([meanIn(page, before, still, ...behind), meanIn(page, midPng, mid, ...behind)]);
  const dashedAt = end.events.find(({ tick, event }) => event.kind === 'dashed' && tick >= still.tick)?.tick;
  const distance = end.player.pos.x - still.player.pos.x;
  const expected = (tuning.dashSpeed * tuning.dashMs) / 1000;
  const trailLift = midRgb[1] - beforeRgb[1];
  const checks = {
    unlockEvent: unlocked.events.some(({ event }) => event.kind === 'powerUnlocked'),
    lastDashStep: end.tick === dashedAt + dashSteps,
    distance: Math.abs(distance - expected) <= TRAIL_TOLERANCE_TILES,
    level: mid.player.pos.y === y,
    trailVisible: trailLift > 8,
    pose: mid.pose.lean > 20,
  };
  return { screenshot: join(outDir, `dash-trail-${device}.png`), shrineShot, distance, expected, dashedAt, endTick: end.tick, trailLift, beforeRgb, midRgb, lean: mid.pose.lean, checks, inconclusive: !checks.lastDashStep, pass: Object.values(checks).every(Boolean) };
}
dashTrail.clock = true;

/** Plays proving-dash.json's input up to its first landing past the gap. */
async function dashGap({ page }, { outDir, device }) {
  await openProving(page);
  const { state, samples } = await playRows(page, 7);
  const screenshot = await shoot(page, outDir, `dash-gap-${device}`);
  const { pos, mode } = state.player;
  const dashed = samples.some((sample) => sample.mode.kind === 'dash');
  return { screenshot, pos, mode: mode.kind, dashed, pass: dashed && mode.kind === 'grounded' && pos.x >= FAR_LEDGE.left && pos.y === FAR_LEDGE.top && state.run.phase.kind === 'playing' };
}

/** Resolves on the first frame after a loaded replay ends, so no round trip sits between the end and the read. */
function playToEnd(page, json) {
  return page.evaluate(
    (text) =>
      new Promise((resolve) => {
        window.__climb.loadReplay(text);
        const sample = () => {
          const state = window.__climb.getState();
          if (state.replay.mode === 'playing') requestAnimationFrame(sample);
          else resolve(state.player);
        };
        requestAnimationFrame(sample);
      }),
    json,
  );
}

/**
 * Plays all of proving-dash.json's input live, whose last dash goes into the right wall, and checks the dash turned
 * into a wall slide without passing the wall. Then loads the file itself and compares its end with the golden.
 */
async function dashWall({ page }, { outDir, device }) {
  await openProving(page);
  const { samples } = await playRows(page, PROVING.frames.length);
  const screenshot = await shoot(page, outDir, `dash-wall-${device}`);
  const slid = samples.some((sample, i) => sample.mode.kind === 'wallSlide' && sample.mode.side === 1 && samples[i - 1]?.mode.kind === 'dash');
  const furthest = Math.max(...samples.map((sample) => sample.pos.x));
  await openProving(page);
  const { pos, vel, mode } = await playToEnd(page, JSON.stringify(PROVING));
  const end = { x: floatBits(pos.x), y: floatBits(pos.y), vx: floatBits(vel.x), vy: floatBits(vel.y), mode: mode.kind };
  const drift = Object.keys(end).filter((key) => end[key] !== GOLDEN[key]);
  return { screenshot, slid, furthest, replayEnd: { pos, mode: mode.kind }, drift, pass: slid && furthest <= AGAINST_RIGHT_WALL && drift.length === 0 };
}

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** Takes the shrine on a phone, then checks Dash appeared beside Jump, inside the safe area. */
async function dashButton({ page }, { outDir, device }) {
  await openProving(page);
  const hiddenBefore = (await rectOf(page, 'dash')).width === 0;
  await playRows(page, 1);
  await page.waitForTimeout(1200);
  const screenshot = await shoot(page, outDir, `dash-button-${device}`);
  const [dash, jump, stick] = await Promise.all([rectOf(page, 'dash'), rectOf(page, 'jump'), rectOf(page, 'stick')]);
  const safe = await page.evaluate(() => {
    const probe = getComputedStyle(document.querySelector('.touch-inset-probe'));
    const px = (v) => Number.parseFloat(v) || 0;
    return { left: px(probe.paddingLeft), right: innerWidth - px(probe.paddingRight), bottom: innerHeight - px(probe.paddingBottom) };
  });
  const checks = {
    hiddenBefore,
    shown: dash.width > 0,
    insideSafeArea: dash.left >= safe.left && dash.right <= safe.right && dash.bottom <= safe.bottom,
    clearOfJump: !overlaps(dash, jump) && dash.right <= jump.left,
    clearOfStick: !overlaps(dash, stick),
  };
  return { screenshot, dash, jump, stick, safe, checks, pass: Object.values(checks).every(Boolean) };
}

/** Holds Right on the stick with one CDP touch and taps Dash with another. */
async function dashTouch(session, { outDir, device }) {
  const { page } = session;
  await openProving(page);
  await playRows(page, 1);
  const rig = createRig(session);
  const stick = await stickPoints(page);
  const dash = await rectOf(page, 'dash');
  await startTracking(page);
  await rig.down(1, stick.land);
  await rig.move(1, stick.right);
  await waitFor(page, () => window.__climb.getState().player.vel.x > 4);
  await rig.down(2, { x: (dash.left + dash.right) / 2, y: (dash.top + dash.bottom) / 2 });
  await rig.up(2);
  await waitFor(page, () => window.__climb.getState().player.mode.kind !== 'dash' && window.__climb.getState().events.some(({ event }) => event.kind === 'dashed'));
  await rig.upAll();
  const samples = await stopTracking(page);
  const screenshot = await shoot(page, outDir, `dash-touch-${device}`);
  const dashes = samples.filter((sample) => sample.mode.kind === 'dash');
  return { screenshot, dashSteps: dashes.length, side: dashes[0]?.mode.side ?? null, pass: dashes.length > 0 && dashes.every((sample) => sample.mode.side === 1) };
}

/** Takes the shrine with real key events, then dashes once with each default dash key and counts the dashes the sim logged. */
async function dashKeys({ page }, { outDir, device }) {
  await openProving(page);
  const settle = (fn, label) => page.waitForFunction(fn, null, { timeout: 8000 }).catch(() => Promise.reject(new Error(`never reached "${label}"`)));
  await page.keyboard.down('ArrowLeft');
  await settle(() => window.__climb.getState().run.powers.dash, 'the shrine');
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.down('ArrowRight');
  await settle(() => window.__climb.getState().player.pos.x >= 3, 'back right');
  await page.keyboard.up('ArrowRight');
  const dashes = {};
  for (const key of ['KeyX', 'KeyF']) {
    await settle(() => window.__climb.getState().player.mode.kind === 'grounded' && window.__climb.getState().player.vel.x === 0, `standing still before ${key}`);
    await page.waitForTimeout(400);
    const since = (await getState(page)).tick;
    await page.keyboard.down(key);
    await page.waitForTimeout(60);
    await page.keyboard.up(key);
    await page.waitForTimeout(300);
    const state = await getState(page);
    dashes[key] = { dashed: dashEvents(state).filter(({ tick }) => tick >= since).length, bindings: state.settings.bindings.dash, x: state.player.pos.x, mode: state.player.mode.kind };
    if (key === 'KeyF') await page.screenshot({ path: join(outDir, `dash-keys-f-${device}.png`) });
    await page.keyboard.press('ArrowLeft');
    await settle(() => window.__climb.getState().player.mode.kind === 'grounded', 'grounded again');
    await page.keyboard.down('ArrowRight');
    await settle(() => window.__climb.getState().player.pos.x >= 3, 'back right');
    await page.keyboard.up('ArrowRight');
    await settle(() => window.__climb.getState().player.vel.x === 0, 'still');
  }
  return {
    dashes,
    screenshot: join(outDir, `dash-keys-f-${device}.png`),
    pass: dashes.KeyX.dashed === 1 && dashes.KeyF.dashed === 1 && dashes.KeyF.bindings.join() === 'KeyX,KeyF',
  };
}

export const dashScenarios = {
  'dash-keys': dashKeys,
  'dash-locked': dashLocked,
  'dash-trail': dashTrail,
  'dash-gap': dashGap,
  'dash-wall': dashWall,
  'dash-button': dashButton,
  'dash-touch': dashTouch,
  'shrine-cap': shrineCap,
};
