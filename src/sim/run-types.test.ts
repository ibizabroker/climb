import { describe, expect, it } from 'vitest';
import { spawnPlayer } from './player';
import { GAMER_START, NEW_CLIMB, perEntity, startRun, stateAt, withStateAt, type RunStart, type RunState } from './run-types';
import { sparkCount } from './sparks';
import { GARDEN, TOWER } from './testkit';
import { worldOf } from './world';

const [low, high] = GARDEN.entities.lanterns.map((lantern) => lantern.index);
const [, farSeed] = GARDEN.entities.seeds.map((seed) => seed.index);

describe('per-entity state', () => {
  const lit = perEntity(GARDEN.entities.lanterns, () => false);

  it('changes one entry in a copy and leaves the original alone', () => {
    const next = withStateAt(lit, low!, true);
    expect([stateAt(next, low!), stateAt(next, high!)]).toEqual([true, false]);
    expect(stateAt(lit, low!)).toBe(false);
  });

  it('returns the same list when the entry does not change', () => {
    expect(withStateAt(lit, high!, false)).toBe(lit);
  });

  it('throws on an index from a bigger world', () => {
    expect(() => stateAt(perEntity([], () => false), low!)).toThrow(RangeError);
  });
});

describe('startRun', () => {
  it('starts a new climb at the spawn with nothing lit, taken, or unlocked', () => {
    const run = startRun(GARDEN, NEW_CLIMB);
    expect(run).toMatchObject({ step: 0, mode: 'normal', checkpoint: null, lit: [false, false], taken: [false, false] });
    expect(run).toMatchObject({ phase: { kind: 'playing' }, powers: { dash: false, glide: false, sling: false }, potion: null, finishedAt: null });
    expect(run.player).toEqual(spawnPlayer(GARDEN));
    expect(run.crumblers).toEqual([{ kind: 'standing' }]);
    expect(run.potionSpots).toEqual([{ kind: 'ready' }]);
  });

  it('starts at a lantern, standing on its base with that lantern lit, and keeps the powers and seeds given', () => {
    const run = startRun(GARDEN, { mode: 'normal', checkpoint: high!, powers: { dash: true, glide: false, sling: false }, taken: [farSeed!] });
    expect(run.player).toMatchObject({ pos: { x: 9, y: 15 }, mode: { kind: 'grounded' } });
    expect(run).toMatchObject({ checkpoint: high, lit: [false, true], taken: [false, true], powers: { dash: true, glide: false, sling: false } });
  });

  it('starts where a start names a spawn, and at the lantern when it names both', () => {
    const spawn = { x: 14, y: 1 };
    expect(startRun(GARDEN, { ...NEW_CLIMB, spawn }).player).toMatchObject({ pos: spawn, mode: { kind: 'grounded' } });
    expect(startRun(GARDEN, { ...NEW_CLIMB, spawn, checkpoint: high! }).player.pos).toEqual({ x: 9, y: 15 });
  });

  it('starts with no spark carried or taken, or with the sparks the start names', () => {
    const world = worldOf({ id: 'sparks', width: 6, rows: ['......', 'S.k.k.', '######'] });
    const second = world.entities.sparks[1]!.index;
    expect(startRun(world, NEW_CLIMB)).toMatchObject({ sparks: 0, sparkTaken: [false, false] });
    expect(startRun(world, { ...NEW_CLIMB, sparks: sparkCount(1), sparkTaken: [second] })).toMatchObject({ sparks: 1, sparkTaken: [false, true] });
    expect(startRun(world, GAMER_START)).not.toHaveProperty('sparks');
  });

  it('takes only a spark count made by sparkCount, which holds it to 0 to SPARK_SLOTS', () => {
    // @ts-expect-error a bare number is not a SparkCount
    const bare: RunStart = { ...NEW_CLIMB, sparks: 2 };
    expect(bare).toHaveProperty('sparks', 2);
    for (const bad of [-1, 2, 0.5, Number.NaN]) expect(() => sparkCount(bad)).toThrow(RangeError);
    expect(sparkCount(1)).toBe(1);
  });

  it("adds the world's entry powers to every start, gamer runs too", () => {
    const arrived = { ...GARDEN, entry: { dash: true, glide: false, sling: false } };
    expect(startRun(arrived, NEW_CLIMB).powers).toEqual({ dash: true, glide: false, sling: false });
    expect(startRun(arrived, { ...NEW_CLIMB, powers: { dash: false, glide: true, sling: false } }).powers).toEqual({ dash: true, glide: true, sling: false });
    expect(startRun(arrived, GAMER_START).powers).toEqual({ dash: true, glide: false, sling: false });
    expect(startRun(GARDEN, NEW_CLIMB).powers).toBe(NEW_CLIMB.powers);
  });

  it('starts a gamer run at the spawn with no lantern state at all', () => {
    const run = startRun(GARDEN, GAMER_START);
    expect(run.mode).toBe('gamer');
    expect(run).not.toHaveProperty('lit');
    expect(run).not.toHaveProperty('checkpoint');
    expect(run.player).toEqual(spawnPlayer(GARDEN));
  });

  it('rejects a checkpoint from a world with more lanterns', () => {
    expect(() => startRun(TOWER, { ...NEW_CLIMB, checkpoint: high! })).toThrow(RangeError);
  });

  it('works in a world without entities', () => {
    expect(startRun(TOWER, NEW_CLIMB)).toMatchObject({ checkpoint: null, lit: [], taken: [], crumblers: [] });
  });
  it('keeps a run assignable after a spread in either mode', () => {
    const stepped = (run: RunState): RunState => ({ ...run, step: run.step + 1 });
    expect(stepped(startRun(GARDEN, NEW_CLIMB)).step).toBe(1);
    expect(stepped(startRun(GARDEN, GAMER_START)).mode).toBe('gamer');
  });
});
