import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { playReplay } from '../sim/replay';
import { worldNamed } from './worlds';

describe('scripts/replays/proving-dash.json', () => {
  const { replay, world } = parseReplay(readFileSync('scripts/replays/proving-dash.json', 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const modes = trace.map((run) => run.player.mode.kind);
  const dashes = modes.flatMap((kind, i) => (kind === 'dash' && modes[i - 1] !== 'dash' ? [i] : []));

  it('takes the shrine before its first dash, and dashes twice', () => {
    const unlocked = trace.findIndex((run) => run.powers.dash);
    expect(unlocked).toBeGreaterThan(0);
    expect(dashes).toHaveLength(2);
    expect(dashes[0]).toBeGreaterThan(unlocked);
  });

  it('crosses the gap a jump alone cannot, onto the far ledge', () => {
    const landed = trace.findIndex((run, i) => i > dashes[0]! && run.player.mode.kind === 'grounded');
    expect(trace[landed]!.player.pos.y).toBe(6);
    expect(trace[landed]!.player.pos.x).toBeGreaterThan(14);
  });

  it('goes from the second dash straight into a slide down the right wall, with no death', () => {
    const slide = modes.indexOf('wallSlide', dashes[1]);
    expect(modes[slide - 1]).toBe('dash');
    expect(trace[slide]!.player.mode).toMatchObject({ side: 1 });
    expect(trace.every((run) => run.phase.kind === 'playing')).toBe(true);
  });
});
