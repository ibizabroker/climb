import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { worldNamed as committedWorld } from '../game/worlds';
import { parseReplay, stringifyReplay } from './replay-json';
import { playReplay, type Replay } from '../sim/replay';
import { stepRun } from '../sim/run';
import { GAMER_START, NEW_CLIMB, startRun, type RunState } from '../sim/run-types';
import { GARDEN, PIT, script, TOWER } from '../sim/testkit';
import { IDLE_FRAME } from '../sim/types';
import { DEFAULT_TUNING, TUNING_RANGES, type Tuning } from '../sim/tuning';
import { worldOf, type World } from '../sim/world';
import { parseSave } from '../store/save';

const SPARKS = worldOf({ id: 'sparks', width: 6, rows: ['......', 'S.k.k.', '######'] });
const SOCKETS = worldOf({ id: 'sockets', width: 8, rows: ['.....L..', '.....#..', 'Sk.l....', '########'] });
const WORLDS: Readonly<Record<string, World>> = { 'test-tower': TOWER, garden: GARDEN, pit: PIT, sparks: SPARKS, sockets: SOCKETS };
const worldNamed = (id: string) => WORLDS[id];
const parse = (value: unknown) => parseReplay(JSON.stringify(value), worldNamed).replay;

const [, high] = GARDEN.entities.lanterns;
const [, farSeed] = GARDEN.entities.seeds;
const frames = script({ steps: 3, move: 1 }, { steps: 2, move: 1, jump: true }, { steps: 1, dash: true });
const start = { mode: 'normal', checkpoint: 'room:1', powers: { dash: true }, taken: ['room:1'] };
const v2 = { version: 2, world: 'garden', tuning: DEFAULT_TUNING, start, frames: [[3, 1, 0, 0, 0, 0], [1, 1, 1, 1, 0, 0], [1, 1, 1, 0, 0, 0], [1, 0, 0, 0, 1, 1]] };
const v1 = { tuning: DEFAULT_TUNING, spawn: { x: 6, y: 169 }, frames: [{ move: 1, jumpHeld: true, jumpPressed: true, dashHeld: true, dashPressed: false }] };

describe('parseReplay, version 2', () => {
  it('reads the world, the frames, and a start that names its lantern and seeds by id', () => {
    expect(parse(v2)).toEqual({
      world: 'garden',
      tuning: DEFAULT_TUNING,
      start: { mode: 'normal', checkpoint: high!.index, powers: { dash: true, glide: false, sling: false }, taken: [farSeed!.index] },
      frames,
    });
    expect(parseReplay(JSON.stringify(v2), worldNamed).world).toBe(GARDEN);
  });

  it('reads a gamer start and a start at the spawn', () => {
    expect(parse({ ...v2, start: { mode: 'gamer' } }).start).toEqual(GAMER_START);
    expect(parse({ ...v2, start: { ...start, checkpoint: null, taken: [] } }).start).toMatchObject({ checkpoint: null, taken: [] });
  });

  it('writes what it reads', () => {
    const { replay, world } = parseReplay(JSON.stringify(v2), worldNamed);
    expect(JSON.parse(stringifyReplay(replay, world))).toEqual(v2);
    const gamer: Replay = { ...replay, start: GAMER_START };
    expect(parse(JSON.parse(stringifyReplay(gamer, world)))).toEqual(gamer);
  });

  it('reads a power added since version 2 as not held when absent, and writes it only when held', () => {
    const glide = { ...v2, start: { ...start, powers: { dash: true, glide: true } } };
    const { replay, world } = parseReplay(JSON.stringify(glide), worldNamed);
    expect(replay.start).toMatchObject({ powers: { dash: true, glide: true } });
    expect(JSON.parse(stringifyReplay(replay, world))).toEqual(glide);
  });

  it('reads a start from before sparks as carrying none and taking none, and writes it with no spark fields', () => {
    const old = { ...v2, world: 'sparks', start: { ...start, checkpoint: null, taken: [] } };
    const { replay, world } = parseReplay(JSON.stringify(old), worldNamed);
    expect(startRun(world, replay.start)).toMatchObject({ sparks: 0, sparkTaken: [false, false] });
    expect(JSON.parse(stringifyReplay(replay, world))).toEqual(old);
  });

  it('reads and writes the sparks a start carries and has taken, by id', () => {
    const carried = { ...v2, world: 'sparks', start: { ...start, checkpoint: null, taken: [], sparks: 1, sparkTaken: ['sparks:1'] } };
    const { replay, world } = parseReplay(JSON.stringify(carried), worldNamed);
    expect(startRun(world, replay.start)).toMatchObject({ sparks: 1, sparkTaken: [false, true] });
    expect(JSON.parse(stringifyReplay(replay, world))).toEqual(carried);
  });

  it('keeps a socket kindled before a Continue lit, written by id, so a replay recorded after Continue starts as the run did', () => {
    const socket = SOCKETS.entities.lanterns.find((lantern) => lantern.dormant)!;
    const fixed = SOCKETS.entities.lanterns.find((lantern) => !lantern.dormant)!;
    const [spark] = SOCKETS.entities.sparks;
    const save = { version: 1, world: 'sockets', lanternId: fixed.id, y: fixed.base.y, powers: { dash: true }, taken: [], steps: 0, sparks: 0, sparkTaken: [spark!.id], kindled: [socket.id] };
    const { start } = parseSave(JSON.stringify(save), SOCKETS, 'sockets')!;
    const json = stringifyReplay({ world: 'sockets', tuning: DEFAULT_TUNING, start, frames: [] }, SOCKETS);
    expect(JSON.parse(json).start).toMatchObject({ checkpoint: fixed.id, kindled: [socket.id] });
    const resumed = startRun(SOCKETS, parseReplay(json, worldNamed).replay.start);
    expect(resumed).toMatchObject({ lit: startRun(SOCKETS, start).lit });
    expect(resumed).toMatchObject({ lit: [true, true] });
  });

  it('writes a start with no socket kindled with no kindled field', () => {
    const json = stringifyReplay({ world: 'sockets', tuning: DEFAULT_TUNING, start: { ...NEW_CLIMB, kindled: [] }, frames: [] }, SOCKETS);
    expect(JSON.parse(json).start).not.toHaveProperty('kindled');
  });

  it('writes every Biome 1 replay back byte for byte', () => {
    const dir = 'scripts/replays';
    const files = readdirSync(dir).filter((file) => file.startsWith('biome-1-') && file.endsWith('.json'));
    expect(files.length).toBeGreaterThanOrEqual(13);
    for (const file of files) {
      const text = readFileSync(`${dir}/${file}`, 'utf8').trimEnd();
      const { replay, world } = parseReplay(text, committedWorld);
      expect(stringifyReplay(replay, world), file).toBe(text);
    }
  });

  it.each([
    ['an unknown world', { world: 'nowhere' }, /world "nowhere" is unknown/],
    ['a missing world', { world: undefined }, /world undefined is unknown/],
    ['a version from the future', { version: 3 }, /version 3/],
    ['a lantern the world does not have', { start: { ...start, checkpoint: 'room:9' } }, /checkpoint "room:9"/],
    ['a lantern index in place of an id', { start: { ...start, checkpoint: 1 } }, /checkpoint 1/],
    ['a seed the world does not have', { start: { ...start, taken: ['room:7'] } }, /taken "room:7"/],
    ['a power that is not a boolean', { start: { ...start, powers: {} } }, /powers.dash/],
    ['more sparks than a run carries', { world: 'sparks', start: { ...start, checkpoint: null, taken: [], sparks: 2, sparkTaken: ['sparks:0', 'sparks:1'] } }, /sparks is not a whole number from 0 to 1/],
    ['a spark carried with none taken', { world: 'sparks', start: { ...start, checkpoint: null, taken: [], sparks: 1 } }, /sparks is not a whole number from 0 to 0/],
    ['a spark carried in a world with none', { start: { ...start, sparks: 1 } }, /sparks is not a whole number from 0 to 0/],
    ['a spark taken twice', { world: 'sparks', start: { ...start, checkpoint: null, taken: [], sparkTaken: ['sparks:1', 'sparks:1'] } }, /sparkTaken names "sparks:1" twice/],
    ['a seed taken twice', { start: { ...start, taken: ['room:1', 'room:1'] } }, /taken names "room:1" twice/],
    ['a kindled lantern that is not a socket', { world: 'sockets', start: { ...start, checkpoint: null, taken: [], kindled: ['sockets:1'] } }, /kindled "sockets:1" is not a socket/],
    ['a spark the world does not have', { start: { ...start, sparkTaken: ['room:0'] } }, /sparkTaken "room:0" is not a spark/],
    ['a later power that is not a boolean', { start: { ...start, powers: { dash: true, glide: 1 } } }, /powers.glide/],
    ['an unknown mode', { start: { mode: 'easy' } }, /mode/],
    ['a start with a checkpoint and a spawn', { start: { ...start, spawn: { x: 2.5, y: 3 } } }, /both/],
    ['a start spawn inside a solid', { start: { ...start, checkpoint: null, spawn: { x: 2.5, y: 2 } } }, /solid/],
    ['one object per frame', { frames: v1.frames }, /row 0/],
    ['a missing tuning field', { tuning: { ...DEFAULT_TUNING, gravity: undefined } }, /gravity/],
  ])('rejects %s', (_, change, message) => {
    expect(() => parse({ ...v2, ...change })).toThrow(message);
  });
});

describe('parseReplay, version 1', () => {
  it('reads a normal run in the test tower from the spawn the file names', () => {
    expect(parse(v1)).toEqual({
      world: 'test-tower',
      tuning: DEFAULT_TUNING,
      start: { ...NEW_CLIMB, spawn: { x: 6, y: 169 } },
      frames: v1.frames,
    });
  });

  it('is written as version 2 with its spawn, and reads back the same', () => {
    const { replay, world } = parseReplay(JSON.stringify(v1), worldNamed);
    const written: unknown = JSON.parse(stringifyReplay(replay, world));
    expect(written).toMatchObject({ version: 2, world: 'test-tower', start: { checkpoint: null, spawn: { x: 6, y: 169 } }, frames: [[1, 1, 1, 1, 1, 0]] });
    expect(parse(written)).toEqual(replay);
  });

  it('reads a file that says "version": 1 as version 1', () => {
    expect(parse({ ...v1, version: 1 })).toEqual(parse(v1));
  });

  it('reads a replay from the level spawn as a new climb', () => {
    expect(parse({ ...v1, spawn: TOWER.spawn }).start).toEqual(NEW_CLIMB);
  });

  it('reads a frame recorded before the dash existed as no dash', () => {
    const old = { ...v1, frames: [{ move: -1, jumpHeld: true, jumpPressed: false }] };
    expect(parse(old).frames).toEqual([{ move: -1, jumpHeld: true, jumpPressed: false, dashHeld: false, dashPressed: false }]);
  });

  it('rejects a dash field that is not a boolean', () => {
    expect(() => parse({ ...v1, frames: [IDLE_FRAME, { ...IDLE_FRAME, dashPressed: 1 }] })).toThrow(/frame 1/);
  });

  it('rejects a tuning field that version 1 always had', () => {
    expect(() => parse({ ...v1, tuning: { ...DEFAULT_TUNING, gravity: undefined } })).toThrow(/gravity/);
  });

  it('rejects a bad frame', () => {
    expect(() => parse({ ...v1, frames: [{ move: 2, jumpHeld: false, jumpPressed: false }] })).toThrow(/frame 0/);
  });

  it('rejects a spawn inside a solid, and accepts one resting on a solid', () => {
    expect(() => parse({ ...v1, spawn: { x: 6, y: 168.5 } })).toThrow(/solid/);
    expect(() => parse(v1)).not.toThrow();
  });

  it('rejects a non-replay', () => {
    expect(() => parseReplay('[]', worldNamed)).toThrow();
  });
});

describe('replay tuning', () => {
  it('reads a tuning key added after version 2 as its default when the file lacks it', () => {
    const ranges = TUNING_RANGES as Record<string, unknown>;
    const defaults = DEFAULT_TUNING as unknown as Record<string, number>;
    const oldFile = { ...v2, tuning: { ...DEFAULT_TUNING } };
    ranges['futureKey'] = { min: 0, max: 100, step: 1 };
    defaults['futureKey'] = 22;
    try {
      expect(parse(oldFile).tuning).toEqual({ ...DEFAULT_TUNING, futureKey: 22 });
      expect(parse({ ...v1, tuning: { ...oldFile.tuning } }).tuning).toEqual({ ...DEFAULT_TUNING, futureKey: 22 });
      expect(() => parse({ ...v2, tuning: { ...DEFAULT_TUNING, futureKey: 1000 } })).toThrow(/futureKey/);
    } finally {
      delete ranges['futureKey'];
      delete defaults['futureKey'];
    }
  });

  it.each([
    ['maxFallSpeed', -5],
    ['coyoteMs', 1e12],
    ['gravity', 0],
    ['runSpeed', 1e9],
  ] as const)('rejects tuning.%s = %s, outside the panel range', (key, value) => {
    for (const replay of [v1, v2]) {
      expect(() => parse({ ...replay, tuning: { ...DEFAULT_TUNING, [key]: value } })).toThrow(new RegExp(key));
    }
  });

  it('accepts tuning at both ends of every panel range', () => {
    for (const edge of ['min', 'max'] as const) {
      const tuning = Object.fromEntries(Object.entries(TUNING_RANGES).map(([key, range]) => [key, range[edge]])) as unknown as Tuning;
      expect(parse({ ...v2, tuning }).tuning).toEqual(tuning);
    }
  });
});

describe('a run and its replay read back from JSON', () => {
  it('are equal to the bit at every step, across a death', () => {
    const inputs = script({ steps: 60, move: 1 }, { steps: 400 }, { steps: 30, jump: true }, { steps: 20, move: 1 }, { steps: 60 });
    const tuning = { ...DEFAULT_TUNING, gravity: 47.5, runSpeed: 8.3 };
    const replay: Replay = { world: 'pit', tuning, start: NEW_CLIMB, frames: inputs };
    const loaded = parseReplay(stringifyReplay(replay, PIT), worldNamed);
    const replayed = playReplay(loaded.replay, loaded.world);

    let run: RunState = startRun(PIT, NEW_CLIMB);
    const bits = ({ pos, vel }: RunState['player']) => [pos.x, pos.y, vel.x, vel.y].map((value) => new Float64Array([value]).buffer);
    inputs.forEach((frame, step) => {
      run = stepRun(run, frame, PIT, tuning);
      expect(replayed[step]).toEqual(run);
      expect(bits(replayed[step]!.player)).toEqual(bits(run.player));
    });
    expect(replayed.filter((state) => state.phase.kind === 'arriving' && state.phase.steps === 0)).toHaveLength(1);
    expect(run.player.pos.x).toBeGreaterThan(PIT.spawn.x);
    expect(run.phase.kind).toBe('playing');
  });
});
