import { describe, expect, it } from 'vitest';
import { loadWorld } from '../level/worlds';
import { runEvents } from './events';
import { startAtLantern } from './lanterns';
import { stepRun } from './run';
import { GAMER_START, NEW_CLIMB, startRun, withStateAt, type NormalRun, type RunState } from './run-types';
import { script, simulateRun } from './testkit';
import { DEFAULT_TUNING } from './tuning';
import type { World } from './world';

const world: World = loadWorld('proving-lanterns');
const [lower, upper] = world.entities.lanterns as [World['entities']['lanterns'][number], World['entities']['lanterns'][number]];
/** Walks off the right end of the spawn ledge and lets go, so the fall is clear of the far wall and its slide. */
const WALK_OFF = script({ steps: 110, move: 1 }, { steps: 600 });

const normal = (run: RunState): NormalRun => {
  if (run.mode !== 'normal') throw new Error('expected a normal run');
  return run;
};

/** The first step on which a death has faded out and the player is back, or fails. */
function respawnIndex(trace: readonly RunState[]): number {
  const index = trace.findIndex((run) => run.phase.kind === 'arriving');
  expect(index).toBeGreaterThan(0);
  return index;
}

describe('stepLanterns', () => {
  it('lights the lantern the body walks into, and makes it the checkpoint', () => {
    const trace = simulateRun(startRun(world, NEW_CLIMB), script({ steps: 90, move: 1 }), world);
    const run = normal(trace.at(-1)!);
    expect(run.lit).toEqual([true, false]);
    expect(run.checkpoint).toBe(lower.index);
    expect(trace.flatMap((step, i) => runEvents(trace[i - 1] ?? startRun(world, NEW_CLIMB), step, world))).toContainEqual({
      kind: 'lanternLit',
      lantern: lower.index,
    });
  });

  it('lights nothing the body only passes beside', () => {
    const trace = simulateRun(startRun(world, NEW_CLIMB), script({ steps: 20, move: 1 }), world);
    expect(normal(trace.at(-1)!).lit).toEqual([false, false]);
    expect(normal(trace.at(-1)!).checkpoint).toBeNull();
  });

  it('lights the lantern when a running jump drops the body through its hanging pods and past its stalk', () => {
    const trace = simulateRun(startRun(world, NEW_CLIMB), script({ steps: 36, move: 1 }, { steps: 52, move: 1, jump: true }, { steps: 60 }), world);
    const landed = trace.at(-1)!;
    expect(landed.player.mode.kind).toBe('grounded');
    expect(landed.player.pos.x).toBeGreaterThan(lower.base.x + 1);
    expect(normal(landed).lit).toEqual([true, false]);
  });

  it('lights nothing from a step left of the stalk or a step right of the pods', () => {
    const start = normal(startRun(world, NEW_CLIMB));
    for (const at of [{ x: lower.base.x - 1.4, y: lower.base.y }, { x: lower.base.x + 1.9, y: lower.base.y + 3 }]) {
      const run = normal(stepRun({ ...start, player: { ...start.player, pos: at } }, script({ steps: 1 })[0]!, world, DEFAULT_TUNING));
      expect(run.lit).toEqual([false, false]);
    }
  });

  it('keeps the highest lit lantern as the checkpoint when a lower one is touched after', () => {
    const start = normal(startRun(world, { ...startAtLantern(world, upper.id)! }));
    expect(start.checkpoint).toBe(upper.index);
    const atLower = { ...start, player: { ...start.player, pos: lower.base } };
    const run = normal(stepRun(atLower, script({ steps: 1 })[0]!, world, DEFAULT_TUNING));
    expect(run.lit).toEqual([true, true]);
    expect(run.checkpoint).toBe(upper.index);
  });

  it('moves the checkpoint up when a higher lantern is touched after a lower one', () => {
    const lit = normal(startRun(world, NEW_CLIMB));
    const first = normal({ ...lit, lit: withStateAt(lit.lit, lower.index, true), checkpoint: lower.index });
    const atUpper = { ...first, player: { ...first.player, pos: upper.base } };
    expect(normal(stepRun(atUpper, script({ steps: 1 })[0]!, world, DEFAULT_TUNING)).checkpoint).toBe(upper.index);
  });

  it('never lights in a gamer run, and the run keeps no lantern state', () => {
    const start = startRun(world, GAMER_START);
    const trace = simulateRun({ ...start, player: { ...start.player, pos: lower.base } }, script({ steps: 30 }), world);
    expect(trace.at(-1)).toMatchObject({ mode: 'gamer' });
    expect(trace.at(-1)).not.toHaveProperty('lit');
    expect(trace.flatMap((step, i) => runEvents(trace[i - 1] ?? start, step, world)).some((event) => event.kind === 'lanternLit')).toBe(false);
  });
});

describe('respawning at a lantern', () => {
  it('stands the player grounded on the lit lantern base after a fatal fall', () => {
    const trace = simulateRun(startRun(world, NEW_CLIMB), WALK_OFF, world);
    const back = trace[respawnIndex(trace)]!;
    expect(back.player).toMatchObject({ pos: lower.base, vel: { x: 0, y: 0 }, mode: { kind: 'grounded' } });
    expect(normal(back).lit).toEqual([true, false]);
  });

  it('comes back at the level spawn when no lantern was lit', () => {
    const start = startRun(world, NEW_CLIMB);
    const trace = simulateRun({ ...start, player: { ...start.player, pos: { x: 9.5, y: 39 }, mode: { ...start.player.mode } } }, script({ steps: 600 }), world);
    expect(trace[respawnIndex(trace)]!.player.pos).toEqual(world.spawn);
  });

  it('comes back at the upper lantern after the lower one was lit later', () => {
    const start = normal(startRun(world, { ...startAtLantern(world, upper.id)! }));
    const atLower = { ...start, player: { ...start.player, pos: { x: 3.5, y: lower.base.y } } };
    const trace = simulateRun(atLower, WALK_OFF, world);
    expect(normal(trace.find((run) => run.player.mode.kind === 'dead')!).lit).toEqual([true, true]);
    expect(trace[respawnIndex(trace)]!.player.pos).toEqual(upper.base);
  });
});

describe('startAtLantern', () => {
  it('starts lit at the named lantern', () => {
    const start = startAtLantern(world, upper.id)!;
    expect(normal(startRun(world, start))).toMatchObject({ checkpoint: upper.index, lit: [false, true], player: { pos: upper.base } });
  });

  it('reads an id that names no lantern as no start', () => {
    expect(startAtLantern(world, 'proving-lanterns:9')).toBeNull();
    expect(startAtLantern(world, null)).toBeNull();
  });

  it('unlocks the power of every shrine below the lantern and none above it', () => {
    const shrine = { kind: 'power', power: 'dash', base: { x: 5.5, y: 20 } } as const;
    const withShrine: World = { ...world, entities: { ...world.entities, shrines: [shrine] } };
    expect(startAtLantern(withShrine, upper.id)!.powers).toEqual({ dash: true, glide: false, sling: false });
    expect(startAtLantern(withShrine, lower.id)!.powers).toEqual({ dash: true, glide: false, sling: false });
    const above: World = { ...world, entities: { ...world.entities, shrines: [{ ...shrine, base: { x: 5.5, y: 42 } }] } };
    expect(startAtLantern(above, lower.id)!.powers).toEqual({ dash: false, glide: false, sling: false });
    expect(startAtLantern(above, upper.id)!.powers).toEqual({ dash: true, glide: false, sling: false });
  });

  it("starts with the world's entry powers below every shrine", () => {
    const glideShrine = { kind: 'power', power: 'glide', base: { x: 5.5, y: 42 } } as const;
    const arrived: World = { ...world, entry: { dash: true, glide: false, sling: false }, entities: { ...world.entities, shrines: [glideShrine] } };
    expect(startAtLantern(arrived, lower.id)!.powers).toEqual({ dash: true, glide: false, sling: false });
    expect(startAtLantern(arrived, upper.id)!.powers).toEqual({ dash: true, glide: true, sling: false });
  });
});
