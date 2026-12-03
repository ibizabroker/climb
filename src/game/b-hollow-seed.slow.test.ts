import { describe, expect, it } from 'vitest';
import { stepRun } from '../sim/run';
import { startRun, type RunState } from '../sim/run-types';
import { DEFAULT_TUNING } from '../sim/tuning';
import { IDLE_FRAME, type InputFrame } from '../sim/types';
import type { World } from '../sim/world';
import { POTIONS } from '../sim/potions';
import { loadWorld } from '../level/worlds';

const full = loadWorld('biome-1');
const seed = full.entities.seeds.find((s) => s.id === 'b-hollow:1')!;
/** Every surface from the shaft's middle nub at 214 to the ledge at 250, well above the lip, is a start. */
const BAND = { bottom: 214, top: 251 };
const world: World = {
  ...full,
  solids: full.solids.filter((r) => r.top > BAND.bottom - 20 && r.bottom < BAND.top + 4),
  entities: { ...full.entities, potions: [] },
};
const base = startRun(world, { mode: 'normal', checkpoint: full.entities.lanterns.find((l) => l.id === 'b-hollow:1')!.index, powers: { dash: false, glide: false }, taken: [] });

const MOVES = [-1, 0, 1] as const;
const RUN_UPS = new Set([6, 24]);
const HOLDS = new Set([1, 6, 40]);
const SLIDES = new Set([20]);
const FLIGHT_STEPS = 360;
const frame = (move: -1 | 0 | 1, jumpHeld = false, jumpPressed = false): InputFrame => ({ ...IDLE_FRAME, move, jumpHeld, jumpPressed });

/** A spot the search stands or clings on, keyed to half a tile, or a whole tile up a wall. */
const keyOf = ({ player: { pos, mode } }: RunState) =>
  mode.kind === 'wallSlide' ? `w${mode.side}:${Math.round(pos.y)}` : `g${Math.round(pos.x * 2)}:${pos.y}`;
const isRest = (run: RunState) => run.player.mode.kind === 'grounded' || run.player.mode.kind === 'wallSlide';

/**
 * Every spot reachable from `starts` by run-ups, jumps of any length, steering in the air and wall jumps, staying
 * inside the band. Returns how many spots it stood or clung on, and the first step that touched the seed.
 */
function search(starts: readonly RunState[]): { spots: number; touched: string | null } {
  const seen = new Set<string>();
  const queue: RunState[] = [];
  let touched: string | null = null;
  const visit = (run: RunState) => {
    const key = keyOf(run);
    if (run.player.pos.y < BAND.bottom - 8 || run.player.pos.y > BAND.top || seen.has(key)) return;
    seen.add(key);
    queue.push(run);
  };
  const advance = (run: RunState, input: InputFrame, from: string): RunState => {
    const next = stepRun(run, input, world, DEFAULT_TUNING);
    if (next.taken[seed.index] && !touched) touched = `${from} -> (${next.player.pos.x.toFixed(2)}, ${next.player.pos.y.toFixed(2)}) ${next.player.mode.kind} input ${JSON.stringify(input)}`;
    return next;
  };
  const fly = (start: RunState, move: -1 | 0 | 1, from: string) => {
    let run = start;
    const clinging = run.player.mode.kind === 'wallSlide';
    for (let i = 0; i < FLIGHT_STEPS; i++) {
      run = advance(run, frame(move), from);
      const { kind } = run.player.mode;
      if (kind === 'dead') return;
      if (kind === 'grounded' || (kind === 'wallSlide' && !clinging)) return visit(run);
    }
  };
  const jump = (start: RunState, from: string) => {
    for (const m1 of MOVES) {
      let run = start;
      for (let h = 1; h <= 40; h++) {
        run = advance(run, frame(m1, true, h === 1), from);
        if (run.player.mode.kind === 'dead') break;
        if (h > 2 && isRest(run)) {
          visit(run);
          break;
        }
        if (HOLDS.has(h)) for (const m2 of MOVES) fly(run, m2, from);
      }
    }
  };
  for (const start of starts) visit(start);
  while (queue.length > 0 && !touched) {
    const run = queue.shift()!;
    const from = keyOf(run);
    jump(run, from);
    if (run.player.mode.kind === 'wallSlide') {
      const side = run.player.mode.side;
      let slid = run;
      for (let i = 1; i <= 30 && slid.player.mode.kind === 'wallSlide'; i++) {
        slid = advance(slid, frame(side), from);
        if (SLIDES.has(i) && slid.player.mode.kind === 'wallSlide') jump(slid, from);
      }
      for (const m of MOVES) fly(run, m, from);
      continue;
    }
    for (const m0 of [-1, 1] as const) {
      let walked = run;
      for (let n = 1; n <= 32; n++) {
        walked = advance(walked, frame(m0), from);
        if (walked.player.mode.kind !== 'grounded') {
          jump(walked, from);
          for (const m2 of MOVES) fly(walked, m2, from);
          break;
        }
        if (RUN_UPS.has(n)) jump(walked, from);
      }
    }
  }
  return { spots: seen.size, touched };
}

const standing = (x: number, y: number, potion: RunState['potion'] = null): RunState => ({
  ...base,
  potion,
  player: { pos: { x, y }, vel: { x: 0, y: 0 }, mode: { kind: 'grounded' } },
});

/** A spot on the middle of each tile of every surface in the band, except the seed's own ledge. */
function ledgeSpots(): RunState[] {
  const rects = [...world.solids, ...world.entities.crumblers.map((c) => c.rect)];
  const spots: RunState[] = [];
  for (const r of rects) {
    if (r.top < BAND.bottom || r.top > BAND.top) continue;
    if (r.top === Math.floor(seed.pos.y) && r.left < seed.pos.x && r.right > seed.pos.x) continue;
    for (let x = Math.max(r.left, 1); x < Math.min(r.right, 17); x++) {
      const clear = !rects.some((o) => o.left < x + 1 && o.right > x && o.bottom < r.top + 1 && o.top > r.top);
      if (clear) spots.push(standing(x + 0.5, r.top));
    }
  }
  return spots;
}

describe('the seed at the top of the Feather shaft', () => {
  it('is out of reach without the Feather from every ledge between the shaft nub at 214 and the ledge at 250', () => {
    const { spots, touched } = search(ledgeSpots());
    expect(touched).toBeNull();
    expect(spots).toBeGreaterThan(100);
  }, 600_000);

  it('is in reach with the Feather from the nub below it, so the search can find it', () => {
    const { touched } = search([standing(15.5, 222, { kind: 'feather', stepsLeft: POTIONS.feather.steps })]);
    expect(touched).not.toBeNull();
  }, 600_000);
});

describe('the crumbler at 241 over the lip', () => {
  it('drops a player who stands on its middle onto the lip at 237, alive', () => {
    let run = standing(14.5, 241);
    for (let i = 0; i < 600; i++) run = stepRun(run, frame(0), world, DEFAULT_TUNING);
    expect(run.player.mode.kind).toBe('grounded');
    expect(run.player.pos.y).toBe(237);
  });
});
