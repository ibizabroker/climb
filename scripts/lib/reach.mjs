// What a drive lane needs to check a touch against the sim's own reaches: the reaches themselves, read from the
// source, scripted input as segments, and a per-frame watch of which reaches the body overlapped.
import { runnerImport } from 'vite';

const ROOT = new URL('../../', import.meta.url).pathname;
const load = async (path) => (await runnerImport(`${ROOT}${path}`, { root: ROOT, logLevel: 'error' })).module;

/** The sim's touch reaches, in tiles from a base: the lantern's, the power shrine's, the gate's, and the tiles at a base. */
export async function loadReaches() {
  const [{ LANTERN_REACH }, { POWER_SHRINE_REACH }, { GATE_REACH }, { BASE_TILES }] = await Promise.all([
    load('src/sim/lanterns.ts'),
    load('src/sim/dash.ts'),
    load('src/sim/crown.ts'),
    load('src/sim/triggers.ts'),
  ]);
  return { lantern: LANTERN_REACH, powerShrine: POWER_SHRINE_REACH, gate: GATE_REACH, baseTiles: BASE_TILES };
}

/** Button events for runs of constant input, one `{ steps, move, jump }` segment after another, as `scriptInput` takes them. */
export function eventsOf(segments) {
  const events = [];
  let step = 0;
  let held = 0;
  let jumping = false;
  for (const { steps, move = 0, jump = false } of segments) {
    if (move !== held) {
      if (held) events.push({ step, button: held > 0 ? 'right' : 'left', down: false });
      if (move) events.push({ step, button: move > 0 ? 'right' : 'left', down: true });
      held = move;
    }
    if (jump !== jumping) events.push({ step, button: 'jump', down: jump });
    jumping = jump;
    step += steps;
  }
  if (held) events.push({ step, button: held > 0 ? 'right' : 'left', down: false });
  if (jumping) events.push({ step, button: 'jump', down: false });
  return { events, steps: step };
}

/** Samples every frame which of `rects`, each in tiles from `base`, the body has overlapped, by name. */
export function watchOverlap(page, base, rects) {
  return page.evaluate(
    ([at, named]) => {
      const watch = { touched: {}, running: true };
      const sample = () => {
        if (!watch.running) return;
        const { player, body } = window.__climb.getState();
        const { x, y } = player.pos;
        for (const [name, r] of Object.entries(named)) {
          const overlaps = x + body.halfWidth > at.x + r.left && x - body.halfWidth < at.x + r.right && y + body.height > at.y + r.bottom && y < at.y + r.top;
          watch.touched[name] = watch.touched[name] || overlaps;
        }
        requestAnimationFrame(sample);
      };
      window.__reachWatch = watch;
      sample();
    },
    [base, rects],
  );
}

export const stopOverlap = (page) =>
  page.evaluate(() => {
    window.__reachWatch.running = false;
    return window.__reachWatch.touched;
  });
