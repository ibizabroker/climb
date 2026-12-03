import { describe, expect, it } from 'vitest';
import { UMBO } from '../art/umbo/spec';
import { DEFAULT_TUNING } from '../sim/tuning';
import { IDLE_FRAME, type Player } from '../sim/types';
import { readFacts, type RigFacts } from './facts';
import { GLIDE } from './glide';
import { createRig } from './rig';
import { animate } from './testkit';

const NO_GLIDE = [
  { steps: 30 },
  { steps: 40, move: 1 },
  { steps: 160, move: 1, jump: true },
  { steps: 60, move: -1 },
  { steps: 200, move: -1, jump: true },
  { steps: 90 },
] as const;

describe('a run that never glides', () => {
  it('poses every step, a fall with jump held among them, with the cap exactly as tall as before the rig knew the glide', () => {
    const run = animate(NO_GLIDE);
    const kinds = new Set(run.map((s) => s.player.mode.kind));
    expect([...kinds].sort()).toEqual(['airborne', 'grounded', 'wallSlide']);
    const before = run.map((s) => 1 + Math.min(0, s.pose.cap.lift) * UMBO.motion.cap.sinkSquashPerUnit);
    expect(run.map((s) => s.pose.cap.sy)).toEqual(before);
  });
});

const SCALE = DEFAULT_TUNING;
const falling = (kind: 'air' | 'glide'): RigFacts => ({
  facing: 1,
  forward: 6,
  rise: kind === 'glide' ? -6 : -14,
  motion: kind === 'glide' ? { kind } : { kind, fallTiles: 3 },
  events: [],
});
/** The poses of `steps` steps of each kind in turn, on one rig. */
function poses(...spans: readonly (readonly ['air' | 'glide', number])[]) {
  const rig = createRig(1);
  return spans.flatMap(([kind, steps]) => Array.from({ length: steps }, () => rig.step(falling(kind), SCALE)));
}

describe('the glide pose', () => {
  const fall = poses(['air', 120]).at(-1)!;
  const glide = poses(['air', 120], ['glide', 120]).at(-1)!;

  it('opens the cap wider and flatter than a fall, and carries it no lower', () => {
    expect(glide.cap.sx).toBeCloseTo(GLIDE.cap.sx, 3);
    expect(glide.cap.sy).toBeCloseTo(GLIDE.cap.sy, 3);
    expect(fall.cap.sx).toBe(1);
    expect(fall.cap.sy).toBe(1);
    expect(glide.cap.lift).toBeGreaterThan(fall.cap.lift);
  });

  it('adds no glow: the chest light is the same as in a fall', () => {
    expect(glide.core).toBe(fall.core);
  });

  it('eases the cap open and shut over several steps, with no jump in its width', () => {
    const run = poses(['air', 60], ['glide', 60], ['air', 60]).map((pose) => pose.cap.sx);
    const widest = Math.max(...run.slice(1).map((sx, i) => Math.abs(sx - run[i]!)));
    expect(widest).toBeLessThan((GLIDE.cap.sx - 1) / 3);
    expect(run[60]).toBeGreaterThan(1);
    expect(run[119]).toBeCloseTo(GLIDE.cap.sx, 3);
    expect(run.at(-1)).toBeCloseTo(1, 3);
  });
});

describe('readFacts', () => {
  const air = (vy: number): Player => ({ pos: { x: 5, y: 8 }, vel: { x: 0, y: vy }, mode: { kind: 'airborne', origin: { via: 'jump' }, steps: 40, bufferedJump: null, fallFrom: 9 } });
  const kind = (current: Player, gliding: boolean) => readFacts(1, current, current, IDLE_FRAME, DEFAULT_TUNING, gliding).motion.kind;

  it('reads a glide only for a falling body on a step that glided', () => {
    expect(kind(air(-6), true)).toBe('glide');
    expect(kind(air(-6), false)).toBe('air');
    expect(kind(air(20), true)).toBe('air');
    expect(kind({ ...air(0), mode: { kind: 'grounded' } }, true)).toBe('ground');
  });
});
