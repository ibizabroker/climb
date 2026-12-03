import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { isGliding } from '../sim/glide';
import { playReplay } from '../sim/replay';
import { startRun, type RunState } from '../sim/run-types';
import { worldNamed } from './worlds';

/** A replay's runs, and for each step whether it glided. */
function played(name: string) {
  const { replay, world } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const before = (i: number): RunState => trace[i - 1] ?? startRun(world, replay.start);
  const gliding = replay.frames.map((frame, i) => isGliding(before(i), frame));
  return { trace, gliding, before, end: trace.at(-1)!.player, alive: trace.every((run) => run.phase.kind === 'playing') };
}

describe('the proving-glide replays', () => {
  it('glide alone: takes the shrine, then crosses the open pit on a glide, with no death', () => {
    const { trace, gliding, end, alive } = played('proving-glide');
    const unlocked = trace.findIndex((run) => run.powers.glide);
    expect(unlocked).toBeGreaterThan(0);
    expect(gliding.indexOf(true)).toBeGreaterThan(unlocked);
    expect(gliding.filter(Boolean).length).toBeGreaterThan(60);
    expect(end).toMatchObject({ mode: { kind: 'grounded' }, pos: { y: 3 } });
    expect(end.pos.x).toBeGreaterThan(14);
    expect(alive).toBe(true);
  });

  it('glide with Feather: every step of the glide over the tunnel pit is under Feather', () => {
    const { gliding, before, end, alive } = played('proving-glide-feather');
    const steps = gliding.flatMap((glides, i) => (glides ? [i] : []));
    expect(steps.length).toBeGreaterThan(60);
    expect(steps.every((i) => before(i).potion?.kind === 'feather')).toBe(true);
    expect(end).toMatchObject({ mode: { kind: 'grounded' }, pos: { y: 12 } });
    expect(end.pos.x).toBeLessThan(3);
    expect(alive).toBe(true);
  });

  it("glide after Wisp: glides, spends Wisp's jump in the air, and glides again to the far ledge", () => {
    const { trace, gliding, before, end, alive } = played('proving-glide-wisp');
    const spent = trace.findIndex((run, i) => before(i).potion?.kind === 'wisp' && run.potion === null);
    expect(before(spent).player.mode.kind).toBe('airborne');
    expect(gliding.slice(0, spent).some(Boolean)).toBe(true);
    expect(gliding.slice(spent).filter(Boolean).length).toBeGreaterThan(30);
    expect(end).toMatchObject({ mode: { kind: 'grounded' }, pos: { y: 18 } });
    expect(end.pos.x).toBeGreaterThan(15);
    expect(alive).toBe(true);
  });
});
