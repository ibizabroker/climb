import { describe, expect, it } from 'vitest';
import { entitiesOf } from '../level/entities';
import { stepRun } from './run';
import { NEW_CLIMB, startRun, type RunState } from './run-types';
import { THORN_INSET } from './hazards';
import { script, simulateRun } from './testkit';
import { DEFAULT_TUNING } from './tuning';
import { IDLE_FRAME } from './types';
import { FALL_LIMIT_TILES, TEST_ROOM, type World } from './world';

/** A floor at y 1, and a one-tile thorn bed whose top is 1 tile above a pit on the right. */
const BED = { left: 6, bottom: 1, right: 7, top: 2 };
const WORLD: World = { ...TEST_ROOM, entities: entitiesOf({ hazards: [{ kind: 'thorns', rect: BED }] }) };

function at(y: number, world: World = WORLD): RunState {
  const run = startRun(world, NEW_CLIMB);
  return { ...run, player: { ...run.player, pos: { x: 6.5, y } } };
}

describe('stepHazards', () => {
  it('lets a body 0.1 tiles into a thorn tile live and kills one 0.2 tiles in', () => {
    const lives = stepRun(at(BED.top - 0.1), IDLE_FRAME, { ...WORLD, solids: [] }, DEFAULT_TUNING);
    expect(lives.player.mode.kind).not.toBe('dead');
    const dies = stepRun(at(BED.top - 0.2), IDLE_FRAME, { ...WORLD, solids: [] }, DEFAULT_TUNING);
    expect(dies.player.mode).toEqual({ kind: 'dead', cause: 'thorns' });
    expect(dies.phase).toEqual({ kind: 'dying', steps: 0 });
  });

  it('spares a body that grazes the side of a bed by less than the inset', () => {
    const side = (x: number) => ({ ...at(1.5), player: { ...at(1.5).player, pos: { x, y: 1.5 } } });
    const free = { ...WORLD, solids: [] };
    const edge = BED.left - 0.375;
    expect(stepRun(side(edge + THORN_INSET - 0.01), IDLE_FRAME, free, DEFAULT_TUNING).player.mode.kind).not.toBe('dead');
    expect(stepRun(side(edge + THORN_INSET + 0.05), IDLE_FRAME, free, DEFAULT_TUNING).player.mode.kind).toBe('dead');
  });

  it('kills a body falling at max speed through a 1-tile bed', () => {
    const world: World = { ...WORLD, solids: [{ left: 0, bottom: 0, right: 18, top: 1 }] };
    const start = at(1 + FALL_LIMIT_TILES / 2, world);
    const falling = { ...start, player: { ...start.player, mode: { kind: 'airborne', origin: { via: 'drop' }, steps: 0, bufferedJump: null, fallFrom: start.player.pos.y } as const } };
    const trace = simulateRun(falling, script({ steps: 200 }), world);
    expect(trace.some((run) => run.player.mode.kind === 'dead' && run.player.mode.cause === 'thorns')).toBe(true);
    expect(Math.max(...trace.map((run) => -run.player.vel.y))).toBeCloseTo(DEFAULT_TUNING.maxFallSpeed);
  });

  it('does nothing without thorns', () => {
    const run = at(1);
    expect(stepRun(run, IDLE_FRAME, TEST_ROOM, DEFAULT_TUNING).player.mode.kind).not.toBe('dead');
  });
});
