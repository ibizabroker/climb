import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { scriptInput, shoot } from './movement.mjs';
import { freezeClock, shootPlayer, until } from './umbo.mjs';

const REPLAYS = new URL('../replays/', import.meta.url);
const GOLDENS = JSON.parse(readFileSync(new URL('goldens.json', REPLAYS), 'utf8'));
const NAMES = ['proving-glide', 'proving-glide-feather', 'proving-glide-wisp'];
/** GLIDE_FALL in src/sim/glide.ts. */
const GLIDE_FALL = 0.3;

async function openProving(page) {
  const url = new URL(page.url());
  url.searchParams.set('world', 'proving-glide');
  await page.goto(url.href);
  await page.waitForFunction(() => window.__climb !== undefined && window.__climb.getState().player.mode.kind === 'grounded');
}

const press = (page, button, down) => scriptInput(page, [{ step: 0, button, down }]);
const airborne = (p) => p.mode.kind === 'airborne';

/** Walks left into the shrine and back to the middle of the ledge, on a clock the harness owns. */
async function takeShrine(page) {
  await press(page, 'left', true);
  const unlocked = await until(page, (_, s) => s.run.powers.glide, 'the shrine');
  await press(page, 'left', false);
  await press(page, 'right', true);
  await until(page, (p) => p.pos.x >= 3.5, 'back right');
  await press(page, 'right', false);
  await until(page, (p) => p.vel.x === 0, 'standing still');
  return unlocked;
}

/** A jump straight up with jump held to the top and on down, read once the fall has reached its speed. */
async function heldFall(page) {
  await press(page, 'jump', true);
  await until(page, airborne, 'the jump');
  return until(page, (p, s) => airborne(p) && p.vel.y < 0 && p.pos.y < s.world.spawn.y + 2.5, 'well into the fall');
}

/** Before the shrine, a fall with jump held is a plain fall. */
async function glideLocked({ page }, { outDir, device }) {
  await openProving(page);
  await freezeClock(page);
  const fall = await heldFall(page);
  const screenshot = await shoot(page, outDir, `glide-locked-${device}`);
  await press(page, 'jump', false);
  const glideSpeed = fall.tuning.maxFallSpeed * GLIDE_FALL;
  return { screenshot, vy: fall.player.vel.y, glideSpeed, powers: fall.run.powers, capSx: fall.pose.cap.sx, pass: !fall.run.powers.glide && fall.player.vel.y < -glideSpeed && fall.pose.cap.sx === 1 };
}
glideLocked.clock = true;

/**
 * Takes the shrine, then jumps with jump held: the fall holds the glide speed and the cap opens. Lets go: the fall
 * speeds up and the cap shuts. Saves Umbo in both.
 */
async function glidePose({ page }, { outDir, device }) {
  await openProving(page);
  await freezeClock(page);
  const unlocked = await takeShrine(page);
  const glide = await heldFall(page);
  const screenshot = await shoot(page, outDir, `glide-${device}`);
  await shootPlayer(page, join(outDir, `glide-pose-${device}.png`));
  await press(page, 'jump', false);
  const fall = await until(page, (p, s) => s.tick >= glide.tick + 12, 'a tenth of a second after letting go');
  await shootPlayer(page, join(outDir, `glide-fall-${device}.png`));
  const peak = await until(page, (p) => p.mode.kind === 'grounded', 'the landing');
  const glideSpeed = glide.tuning.maxFallSpeed * GLIDE_FALL;
  const checks = {
    unlockEvent: unlocked.events.some(({ event }) => event.kind === 'powerUnlocked' && event.power === 'glide'),
    glideSpeed: glide.player.vel.y === -glideSpeed,
    capOpen: glide.pose.cap.sx > 1.25 && glide.pose.cap.sy < 0.9,
    fasterAfterRelease: fall.player.vel.y < -glideSpeed,
    capShut: fall.pose.cap.sx < glide.pose.cap.sx - 0.2,
    noDeath: peak.run.phase.kind === 'playing',
  };
  return { screenshot, vy: { glide: glide.player.vel.y, released: fall.player.vel.y }, cap: { glide: glide.pose.cap, released: fall.pose.cap }, checks, pass: Object.values(checks).every(Boolean) };
}
glidePose.clock = true;

function floatBits(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  return view.getBigUint64(0).toString(16).padStart(16, '0');
}

/** Resolves on the first frame after a loaded replay ends, with whether any frame showed the open cap. */
function playToEnd(page, json) {
  return page.evaluate(
    (text) =>
      new Promise((resolve) => {
        window.__climb.loadReplay(text);
        let widest = 1;
        const sample = () => {
          const state = window.__climb.getState();
          widest = Math.max(widest, state.pose.cap.sx);
          if (state.replay.mode === 'playing') requestAnimationFrame(sample);
          else resolve({ player: state.player, phase: state.run.phase.kind, widest });
        };
        requestAnimationFrame(sample);
      }),
    json,
  );
}

/** Plays the three committed glide replays in the page and compares where each ends with its golden, to the bit. */
async function glideReplays({ page }, { outDir, device }) {
  const results = {};
  let screenshot;
  for (const name of NAMES) {
    await openProving(page);
    const { player, phase, widest } = await playToEnd(page, readFileSync(new URL(`${name}.json`, REPLAYS), 'utf8'));
    screenshot = await shoot(page, outDir, `${name}-${device}`);
    const { pos, vel, mode } = player;
    const end = { x: floatBits(pos.x), y: floatBits(pos.y), vx: floatBits(vel.x), vy: floatBits(vel.y), mode: mode.kind };
    const drift = Object.keys(end).filter((key) => end[key] !== GOLDENS[name][key]);
    results[name] = { pos, mode: mode.kind, phase, capWidest: widest, drift };
  }
  return { screenshot, results, pass: Object.values(results).every((r) => r.drift.length === 0 && r.phase === 'playing' && r.capWidest > 1.25) };
}

export const glideScenarios = { 'glide-locked': glideLocked, 'glide-pose': glidePose, 'glide-replays': glideReplays };
