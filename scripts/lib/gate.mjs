import { getState, scriptInput, shoot } from './movement.mjs';
import { eventsOf, loadReaches, stopOverlap, watchOverlap } from './reach.mjs';
import { bodyScreenRectPx, freezeClock, shootZoomed, until } from './umbo.mjs';

const FRAME_MS = 1000 / 60;
/**
 * Frames from the finish to each screenshot, each counted from the one before: the veil half lifted, the gate open
 * before the end card shows, and the end card over it.
 */
const MOMENTS = [['waking', 40], ['open', 34], ['card', 90]];
/** The gate's quad, in tiles: what a close screenshot frames. */
const QUAD = { halfWidth: 2.2, height: 5.4 };

/** A screenshot of the gate alone, enlarged. */
async function shootGate(page, outDir, name, base) {
  const { viewport, camera } = await getState(page);
  const screen = page.viewportSize();
  const box = bodyScreenRectPx(base, QUAD, viewport, screen).at(camera.y);
  const x = Math.max(0, box.left);
  const y = Math.max(0, box.top);
  const path = `${outDir}/${name}.png`;
  await shootZoomed(page, path, { x, y, width: Math.min(screen.width, box.right) - x, height: Math.min(screen.height, box.bottom) - y });
  return path;
}

/**
 * On a clock the harness owns, Umbo walks from the spawn toward the gate of `proving-crown`. The run finishes on the
 * drawn gate's near stalk, before the body reaches the tiles at the gate's base, and the page stops stepping there.
 * Screenshots the gate at rest and open, each whole and close.
 */
async function gateTouch({ page }, { outDir, device }) {
  const url = new URL(page.url());
  url.searchParams.set('world', 'proving-crown');
  await page.goto(url.href);
  await page.waitForFunction(() => window.__climb !== undefined && window.__climb.getState().player.mode.kind === 'grounded');
  await freezeClock(page);
  const { world, body } = await getState(page);
  const gate = world.entities.shrines.find((s) => s.kind === 'crown');
  const { gate: reach, baseTiles } = await loadReaches();
  await watchOverlap(page, gate.base, { reach, baseTiles });
  const rest = [await shoot(page, outDir, `gate-rest-${device}`), await shootGate(page, outDir, `gate-rest-close-${device}`, gate.base)];
  await scriptInput(page, eventsOf([{ steps: 1200, move: 1 }]).events);
  const finished = await until(page, (_, s) => s.app === 'finished', 'the gate reached');
  const shots = {};
  for (const [name, frames] of MOMENTS) {
    for (let i = 0; i < frames; i++) await page.clock.runFor(FRAME_MS);
    shots[name] = [await shoot(page, outDir, `gate-${name}-${device}`), await shootGate(page, outDir, `gate-${name}-close-${device}`, gate.base)];
  }
  const touched = await stopOverlap(page);
  const { player, run } = await getState(page);
  const rightEdge = player.pos.x + body.halfWidth - gate.base.x;
  const checks = {
    finished: run.finishedAt !== null,
    touchedGate: touched.reach,
    clearOfBaseTiles: !touched.baseTiles && rightEdge < baseTiles.left,
    stoppedAtTheGate: player.pos.x === finished.player.pos.x && rightEdge > reach.left,
  };
  return { screenshot: shots.open[0], rest, ...shots, rightEdge, reach, touched, finishedAt: run.finishedAt, checks, pass: Object.values(checks).every(Boolean) };
}

export const gateScenarios = { 'gate-touch': gateTouch };
