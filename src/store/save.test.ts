import { afterEach, describe, expect, it, vi } from 'vitest';
import { worldOf } from '../sim/world';
import { stepLanterns } from '../sim/lanterns';
import { startRun, withStateAt, GAMER_START, NEW_CLIMB, type RunState } from '../sim/run-types';
import { sparkCount } from '../sim/sparks';
import type { World } from '../sim/world';
import { SAVE_STORAGE_KEY, arrivalSave, bestSteps, changesSave, clearSave, completion, loadSave, parseBests, parseSave, savedWorld, saveOf, withFinish, writeSave, type Save } from './save';

const room = (id: string, spawn: boolean) => ({
  id,
  width: 10,
  rows: [
    '#........#',
    '#.*......#',
    '#...L....#',
    '#...##...#',
    '#........#',
    '#.......*#',
    spawn ? '#.S.L....#' : '#..L.....#',
    '##########',
  ],
});

const world: World = worldOf(room('a', true), room('b', false));
const lanterns = world.entities.lanterns;
const seeds = world.entities.seeds;
const upper = lanterns[lanterns.length - 1]!;
const lower = lanterns[0]!;

const normal = (checkpoint: number | null, taken: number[] = []): RunState =>
  startRun(world, { ...NEW_CLIMB, checkpoint: checkpoint as never, taken: taken as never, powers: { dash: true, glide: false } });

const save = (over: Partial<Save> = {}): Save => ({
  version: 1,
  world: 'w',
  lanternId: upper.id,
  y: upper.base.y,
  powers: { dash: true, glide: false },
  taken: [seeds[0]!.id],
  takenAt: [[seeds[0]!.pos.x, seeds[0]!.pos.y]],
  steps: 500,
  ...over,
});
const parse = (value: unknown) => parseSave(JSON.stringify(value), world, 'w');

describe('the level fixture', () => {
  it('has four lanterns and four seeds', () => {
    expect([lanterns.length, seeds.length]).toEqual([4, 4]);
  });
});

describe('save', () => {
  it('round trips a normal run through its JSON', () => {
    const run = { ...normal(upper.index, [seeds[0]!.index]), step: 120 };
    const written = saveOf(run, world, 'w', 380);
    expect(written).toEqual(save());
    expect(parse(written)).toEqual({
      start: { mode: 'normal', checkpoint: upper.index, powers: { dash: true, glide: false }, taken: [seeds[0]!.index] },
      steps: 500,
      earlier: {},
    });
  });

  it('writes nothing for a gamer run, and nothing before a lantern is lit', () => {
    expect(saveOf(startRun(world, GAMER_START), world, 'w', 0)).toBeNull();
    expect(saveOf(normal(null), world, 'w', 0)).toBeNull();
  });

  it.each(['not json', '[1]', '42', 'null', '{}', '{"version":2}'])('reads %s as no save', (raw) => {
    expect(parseSave(raw, world, 'w')).toBeNull();
    expect(parseSave(null, world, 'w')).toBeNull();
  });

  it('ignores a save for another world', () => {
    expect(parse(save({ world: 'other' }))).toBeNull();
  });

  it.each([{ steps: -1 }, { steps: 1.5 }, { steps: 'x' }])('rejects %j steps', (over) => {
    expect(parse({ ...save(), ...over })).toBeNull();
  });

  it('falls back to the highest lantern at or below the saved height when the id is gone', () => {
    const renamed = parse(save({ lanternId: 'gone:9', y: upper.base.y }))?.start.checkpoint;
    expect(renamed).toBe(upper.index);
    const between = parse(save({ lanternId: 'gone:9', y: lower.base.y + 0.5 }))?.start.checkpoint;
    expect(between).toBe(lower.index);
  });

  it('ignores an id that now names a lantern at another height', () => {
    expect(parse(save({ lanternId: upper.id, y: lower.base.y + 0.5 }))?.start.checkpoint).toBe(lower.index);
    expect(parse(save({ lanternId: lower.id, y: upper.base.y }))?.start.checkpoint).toBe(upper.index);
  });

  it('drops a seed whose id now names another position, and trusts the id of an older save', () => {
    const moved = parse(save({ taken: [seeds[0]!.id], takenAt: [[seeds[1]!.pos.x, seeds[1]!.pos.y]] }));
    expect(moved?.start.taken).toEqual([]);
    const old = parse({ ...save(), takenAt: undefined });
    expect(old?.start.taken).toEqual([seeds[0]!.index]);
  });

  it('is no save when no lantern is at or below the saved height', () => {
    expect(parse(save({ lanternId: 'gone:9', y: lower.base.y - 1 }))).toBeNull();
    expect(parse({ ...save(), lanternId: 'gone:9', y: undefined })).toBeNull();
  });

  it('defaults a missing or corrupt power to locked, and drops a seed the world lacks', () => {
    const read = parse({ ...save(), powers: 7, taken: [seeds[1]!.id, 'gone:1'], takenAt: [[seeds[1]!.pos.x, seeds[1]!.pos.y], [0, 0]] });
    expect(read?.start.powers).toEqual({ dash: false, glide: false });
    expect(read?.start.taken).toEqual([seeds[1]!.index]);
  });
});

describe('progress after the lantern', () => {
  it('writes later steps and the seeds taken since, with the checkpoint lantern unchanged', () => {
    const lit = { ...normal(lower.index), step: 100 };
    const later = { ...normal(lower.index, [seeds[1]!.index]), step: 700 };
    const first = saveOf(lit, world, 'w', 50)!;
    const second = saveOf(later, world, 'w', 50)!;
    expect([first.steps, second.steps]).toEqual([150, 750]);
    expect(second.lanternId).toBe(first.lanternId);
    expect(second.taken).toEqual([seeds[1]!.id]);
  });

  it.each(['lanternLit', 'seedTaken', 'sparkTaken', 'powerUnlocked'])('saves on %s and not on other events', (kind) => {
    expect(changesSave([{ kind } as never])).toBe(true);
    expect(changesSave([{ kind: 'respawned' } as never])).toBe(false);
  });
});

describe('a climb through a gate', () => {
  afterEach(() => vi.unstubAllGlobals());

  it("continues from the next world's spawn as a new climb there, before any lantern is lit", () => {
    expect(parse(arrivalSave(world, 'w'))).toEqual({ start: NEW_CLIMB, steps: 0, earlier: {} });
    expect(startRun(world, NEW_CLIMB).player.pos).toEqual(world.spawn);
  });

  it('carries the time of the biomes below, before and after a lantern is lit', () => {
    const earlier = { 'biome-1': 4000 };
    expect(parse(arrivalSave(world, 'w', earlier, 60))).toEqual({ start: NEW_CLIMB, steps: 60, earlier });
    expect(parse(saveOf(normal(upper.index), world, 'w', 0, earlier))?.earlier).toEqual(earlier);
  });

  it('is for its own world only', () => {
    expect(parseSave(JSON.stringify(arrivalSave(world, 'w')), world, 'v')).toBeNull();
  });

  it('names the world the page boots, and none for a missing, corrupt or blocked store', () => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value) });
    expect(savedWorld()).toBeNull();
    items.set(SAVE_STORAGE_KEY, '{');
    expect(savedWorld()).toBeNull();
    expect(writeSave(arrivalSave(world, 'biome-2'))).toBe(true);
    expect(savedWorld()).toBe('biome-2');
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
    });
    expect(savedWorld()).toBeNull();
  });
});

describe('a finished climb', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('leaves no save to continue from once it is cleared', () => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key),
    });
    const save = saveOf(normal(upper.index), world, 'w', 0)!;
    expect(writeSave(save)).toBe(true);
    expect(loadSave(world, 'w')).not.toBeNull();
    expect(clearSave()).toBe(true);
    expect(items.has(SAVE_STORAGE_KEY)).toBe(false);
    expect(loadSave(world, 'w')).toBeNull();
  });

  it('survives a blocked store', () => {
    vi.stubGlobal('localStorage', {
      removeItem: () => {
        throw new Error('blocked');
      },
    });
    expect(clearSave()).toBe(false);
  });
});

describe('sparks', () => {
  const sparkWorld = worldOf({ id: 's', width: 8, rows: ['#......#', '#..l.L.#', '#.####.#', '#......#', '#S.k.k.#', '########'] });
  const [first, second] = sparkWorld.entities.sparks;
  const socket = sparkWorld.entities.lanterns.find((lantern) => lantern.dormant)!;
  const fixed = sparkWorld.entities.lanterns.find((lantern) => !lantern.dormant)!;
  const checkpoint = socket.index;
  const carrying = startRun(sparkWorld, { ...NEW_CLIMB, checkpoint, sparks: sparkCount(1), sparkTaken: [first!.index, second!.index] });
  const written = saveOf(carrying, sparkWorld, 's', 0)!;
  const read = (over: Record<string, unknown>) => parseSave(JSON.stringify({ ...written, ...over }), sparkWorld, 's');

  it('round trips the spark carried and the sparks taken', () => {
    expect(written).toMatchObject({ sparks: 1, sparkTaken: [first!.id, second!.id] });
    expect(read({})?.start).toMatchObject({ checkpoint, sparks: 1, sparkTaken: [first!.index, second!.index] });
  });

  it('reads an old save with no spark fields as carrying none and having taken none', () => {
    expect(read({ sparks: undefined, sparkTaken: undefined, sparkTakenAt: undefined })?.start).toMatchObject({ sparks: 0, sparkTaken: [] });
  });

  it('clamps a count past the slots or the sparks taken, and reads a corrupt one as none, still offering Continue', () => {
    expect(read({ sparks: 5 })?.start.sparks).toBe(1);
    expect(read({ sparks: 1, sparkTaken: [], sparkTakenAt: [] })?.start.sparks).toBe(0);
    for (const bad of [-1, 0.5, 'one', null]) expect(read({ sparks: bad })?.start.sparks).toBe(0);
  });

  it('drops a spark that moved, as it drops a seed', () => {
    expect(read({ sparkTakenAt: [[0, 0], [second!.pos.x, second!.pos.y]] })?.start.sparkTaken).toEqual([second!.index]);
  });

  it('keeps a kindled socket that is not the checkpoint lit through Continue, so touching it again spends no spark', () => {
    const run = startRun(sparkWorld, { ...NEW_CLIMB, checkpoint: fixed.index, sparks: sparkCount(1), sparkTaken: [first!.index, second!.index] });
    const kindled = saveOf({ ...run, lit: withStateAt(run.lit, socket.index, true) }, sparkWorld, 's', 0)!;
    expect(kindled).toMatchObject({ lanternId: fixed.id, kindled: [socket.id], kindledAt: [[socket.base.x, socket.base.y]] });
    const resumed = startRun(sparkWorld, parseSave(JSON.stringify(kindled), sparkWorld, 's')!.start);
    const touched = stepLanterns({ ...resumed, player: { ...resumed.player, pos: socket.base } }, { world: sparkWorld } as never);
    expect(touched).toMatchObject({ sparks: 1, checkpoint: fixed.index, lit: [true, true] });
  });

  it('drops a kindled socket that moved, and reads an old save with none as having kindled none', () => {
    expect(read({ kindled: [socket.id], kindledAt: [[0, 0]] })?.start.kindled).toEqual([]);
    expect(read({ kindled: undefined, kindledAt: undefined })?.start.kindled).toEqual([]);
  });

  it('ties the sockets kindled to the sparks taken, counting a socket checkpoint once, and still offers Continue', () => {
    const atFixed = { lanternId: fixed.id, y: fixed.base.y, kindled: [socket.id], kindledAt: [[socket.base.x, socket.base.y]] };
    expect(read({ ...atFixed, sparks: 1, sparkTaken: [first!.id], sparkTakenAt: [[first!.pos.x, first!.pos.y]] })?.start).toMatchObject({ kindled: [socket.index], sparks: 0 });
    expect(read({ ...atFixed, sparks: 1, sparkTaken: [], sparkTakenAt: [] })?.start).toMatchObject({ checkpoint: fixed.index, kindled: [], sparks: 0 });
    expect(read({ sparks: 1, sparkTaken: [first!.id], sparkTakenAt: [[first!.pos.x, first!.pos.y]] })?.start).toMatchObject({ checkpoint, kindled: [], sparks: 0 });
  });

  it('drops a kindled socket above the checkpoint, so lighting another never moves the checkpoint up', () => {
    const tall = worldOf({ id: 't', width: 8, rows: ['#.l....#', '#.##...#', '#....L.#', '#....#.#', '#Skk...#', '########'] });
    const high = tall.entities.lanterns.find((lantern) => lantern.dormant)!;
    const low = tall.entities.lanterns.find((lantern) => !lantern.dormant)!;
    const run = startRun(tall, { ...NEW_CLIMB, checkpoint: low.index, sparkTaken: tall.entities.sparks.map((spark) => spark.index) });
    const raw = JSON.stringify(saveOf({ ...run, lit: withStateAt(run.lit, high.index, true) }, tall, 't', 0));
    expect(parseSave(raw, tall, 't')?.start).toMatchObject({ checkpoint: low.index, kindled: [] });
  });

  it('writes no spark or socket fields in a world without them', () => {
    const keys = Object.keys(saveOf(normal(upper.index), world, 'w', 0)!);
    for (const key of ['sparks', 'kindled', 'kindledAt']) expect(keys).not.toContain(key);
    expect(parseSave(JSON.stringify(save()), world, 'w')?.start).not.toHaveProperty('kindled');
  });
});

describe('best times', () => {
  it('keeps the fewest steps for each world and mode', () => {
    let bests = withFinish({}, 'w', 'normal', 900);
    bests = withFinish(bests, 'w', 'gamer', 1500);
    expect(withFinish(bests, 'w', 'normal', 950)).toBe(bests);
    bests = withFinish(bests, 'w', 'normal', 800);
    expect([bestSteps(bests, 'w', 'normal'), bestSteps(bests, 'w', 'gamer'), bestSteps(bests, 'x', 'normal')]).toEqual([800, 1500, null]);
  });

  it('reads a round trip, and drops a corrupt entry', () => {
    const stored = JSON.stringify({ version: 1, times: { 'w/normal': 800, 'w/gamer': 'x', 'w/bad': -3 } });
    expect(parseBests(stored)).toEqual({ 'w/normal': 800 });
    expect(parseBests('nope')).toEqual({});
  });
});

describe('completion', () => {
  it('is seeds taken over seeds in the world', () => {
    expect(completion(normal(null))).toBe(0);
    expect(completion(normal(null, [seeds[0]!.index]))).toBe(1 / seeds.length);
    expect(completion(startRun(world, GAMER_START))).toBe(0);
  });
});
