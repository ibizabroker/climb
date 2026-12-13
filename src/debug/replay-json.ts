import { POWERS, type Power } from '../level/entities';
import { overlapsSolid } from '../sim/collide';
import { PLAYER_BODY } from '../sim/player';
import type { Replay } from '../sim/replay';
import { GAMER_START, NO_POWERS, type Powers, type RunStart } from '../sim/run-types';
import { DEFAULT_TUNING, inTuningRange, type Tuning } from '../sim/tuning';
import { SPARK_SLOTS, sparkCount, type SparkCount } from '../sim/sparks';
import type { InputFrame, Vec2 } from '../sim/types';
import type { World } from '../sim/world';
import { encodeFrames, parseFrameRows } from '../sim/replay-frames';

export type WorldLookup = (id: string) => World | undefined;

export interface LoadedReplay {
  readonly replay: Replay;
  /** The world that `replay.world` names. */
  readonly world: World;
}

/** A replay from before version 2 has no world of its own. Every one was recorded here. */
const V1_WORLD = 'test-tower';

/** A version 1 or 2 replay holds exactly these. A tuning field added since reads as its default, which leaves the run as recorded. */
const V2_TUNING_KEYS: ReadonlySet<string> = new Set([
  'runAcceleration',
  'runSpeed',
  'airControl',
  'gravity',
  'fallGravityMultiplier',
  'maxFallSpeed',
  'jumpVelocity',
  'jumpCutMultiplier',
  'coyoteMs',
  'jumpBufferMs',
  'wallSlideSpeed',
  'wallJumpVelocityX',
  'wallJumpVelocityY',
  'wallJumpLockMs',
  'cornerCorrection',
] satisfies (keyof Tuning)[]);

/** A version 2 replay always names these. A power added since is written only when held, and reads as not held when absent. */
const V2_POWERS: ReadonlySet<Power> = new Set(['dash']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** A frame recorded before the dash existed has no dash fields, and no dash was pressed in it. */
function parseDash(value: unknown): boolean | null {
  if (value === undefined) return false;
  return typeof value === 'boolean' ? value : null;
}

function parseV1Frame(value: unknown, index: number): InputFrame {
  const dashHeld = isRecord(value) ? parseDash(value['dashHeld']) : null;
  const dashPressed = isRecord(value) ? parseDash(value['dashPressed']) : null;
  if (
    !isRecord(value) ||
    (value['move'] !== -1 && value['move'] !== 0 && value['move'] !== 1) ||
    typeof value['jumpHeld'] !== 'boolean' ||
    typeof value['jumpPressed'] !== 'boolean' ||
    dashHeld === null ||
    dashPressed === null
  ) {
    throw new Error(`replay frame ${index} is not an input frame`);
  }
  return {
    move: value['move'],
    jumpHeld: value['jumpHeld'],
    jumpPressed: value['jumpPressed'],
    dashHeld,
    dashPressed,
  };
}

/** Strict, unlike stored tuning: a defaulted field would silently change the run. Only a key outside `required` may be absent. */
function parseTuning(value: unknown, required: ReadonlySet<string>): Tuning {
  if (!isRecord(value)) throw new Error('replay tuning is not an object');
  const tuning = { ...DEFAULT_TUNING };
  for (const key of Object.keys(DEFAULT_TUNING) as (keyof Tuning)[]) {
    const read = value[key];
    if (read === undefined && !required.has(key)) continue;
    if (!inTuningRange(key, read)) throw new Error(`replay tuning.${key} is not a number inside the panel range`);
    tuning[key] = read;
  }
  return tuning;
}

function parseSpawn(value: unknown, world: World): Vec2 {
  if (!isRecord(value) || !isFiniteNumber(value['x']) || !isFiniteNumber(value['y'])) {
    throw new Error('replay spawn is not a point');
  }
  const spawn = { x: value['x'], y: value['y'] };
  if (overlapsSolid(spawn, PLAYER_BODY, world.solids)) throw new Error('replay spawn is inside a solid');
  return spawn;
}

function parsePowers(value: unknown): Powers {
  const powers = { ...NO_POWERS };
  for (const power of POWERS) {
    const has = isRecord(value) ? value[power] : undefined;
    if (has === undefined && isRecord(value) && !V2_POWERS.has(power)) continue;
    if (typeof has !== 'boolean') throw new Error(`replay start.powers.${power} is not a boolean`);
    powers[power] = has;
  }
  return powers;
}

function indicesNamed<I>(entities: readonly { readonly id: string; readonly index: I }[], value: unknown, field: string, noun: string): I[] {
  if (!Array.isArray(value)) throw new Error(`replay start.${field} is not an array`);
  return value.map((id: unknown, n) => {
    if (value.indexOf(id) !== n) throw new Error(`replay start.${field} names ${JSON.stringify(id)} twice`);
    const entity = entities.find((candidate) => candidate.id === id);
    if (!entity) throw new Error(`replay start.${field} ${JSON.stringify(id)} is not a ${noun} of the world`);
    return entity.index;
  });
}

/** Absent in a replay from before sparks, which carried none. A spark carried is one taken, so no more than `taken`. */
function parseSparks(value: unknown, taken: number): SparkCount | undefined {
  if (value === undefined) return undefined;
  const most = Math.min(SPARK_SLOTS, taken);
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= most) return sparkCount(value);
  throw new Error(`replay start.sparks is not a whole number from 0 to ${most}, the slots and the sparks taken`);
}

/** A start names its lantern, seeds, sparks and kindled sockets by id, so a level edit that renumbers them leaves the replay's start alone. */
function parseStart(value: unknown, world: World): RunStart {
  if (!isRecord(value)) throw new Error('replay start is not an object');
  if (value['mode'] === 'gamer') return GAMER_START;
  if (value['mode'] !== 'normal') throw new Error("replay start.mode is not 'normal' or 'gamer'");
  const { lanterns, seeds, sparks } = world.entities;
  const id = value['checkpoint'];
  const lantern = lanterns.find((candidate) => candidate.id === id);
  if (id !== null && !lantern) throw new Error(`replay start.checkpoint ${JSON.stringify(id)} is not a lantern of the world`);
  const taken = indicesNamed(seeds, value['taken'], 'taken', 'seed');
  const sparkTaken = value['sparkTaken'] === undefined ? undefined : indicesNamed(sparks, value['sparkTaken'], 'sparkTaken', 'spark');
  const carried = parseSparks(value['sparks'], sparkTaken?.length ?? 0);
  const sockets = lanterns.filter((candidate) => candidate.dormant);
  const kindled = value['kindled'] === undefined ? undefined : indicesNamed(sockets, value['kindled'], 'kindled', 'socket');
  const start = {
    mode: 'normal',
    checkpoint: lantern?.index ?? null,
    powers: parsePowers(value['powers']),
    taken,
    ...(carried === undefined ? {} : { sparks: carried }),
    ...(sparkTaken === undefined ? {} : { sparkTaken }),
    ...(kindled === undefined ? {} : { kindled }),
  } as const;
  if (value['spawn'] === undefined) return start;
  if (lantern) throw new Error('replay start has both a checkpoint and a spawn');
  return { ...start, spawn: parseSpawn(value['spawn'], world) };
}

function parseV1(raw: Record<string, unknown>, worldNamed: WorldLookup): LoadedReplay {
  const world = worldNamed(V1_WORLD);
  if (!world) throw new Error(`a version 1 replay runs in '${V1_WORLD}', and that world is unknown`);
  const tuning = parseTuning(raw['tuning'], V2_TUNING_KEYS);
  const spawn = parseSpawn(raw['spawn'], world);
  if (!Array.isArray(raw['frames'])) throw new Error('replay frames is not an array');
  const atLevelSpawn = spawn.x === world.spawn.x && spawn.y === world.spawn.y;
  const start = { mode: 'normal', checkpoint: null, powers: NO_POWERS, taken: [] } as const;
  const replay = { world: V1_WORLD, tuning, start: atLevelSpawn ? start : { ...start, spawn }, frames: raw['frames'].map(parseV1Frame) };
  return { replay, world };
}

/**
 * Reads version 2, and version 1 as the version 2 replay it stands for: in the test tower, a normal run
 * from the file's spawn. Throws on anything else, and on a world that `worldNamed` does not know.
 */
export function parseReplay(json: string, worldNamed: WorldLookup): LoadedReplay {
  const raw: unknown = JSON.parse(json);
  if (!isRecord(raw)) throw new Error('replay is not an object');
  if (raw['version'] === undefined || raw['version'] === 1) return parseV1(raw, worldNamed);
  if (raw['version'] !== 2) throw new Error(`replay version ${JSON.stringify(raw['version'])} is not 1 or 2`);
  const id = raw['world'];
  const world = typeof id === 'string' ? worldNamed(id) : undefined;
  if (typeof id !== 'string' || !world) throw new Error(`replay world ${JSON.stringify(id)} is unknown`);
  const replay = { world: id, tuning: parseTuning(raw['tuning'], V2_TUNING_KEYS), start: parseStart(raw['start'], world), frames: parseFrameRows(raw['frames']) };
  return { replay, world };
}

function powersJson(powers: Powers): Partial<Powers> {
  return Object.fromEntries(POWERS.filter((power) => V2_POWERS.has(power) || powers[power]).map((power) => [power, powers[power]]));
}

/** Sparks and kindled sockets are written only when the start has some, so a start from before sparks is written as it always was. */
function startJson(start: RunStart, world: World): unknown {
  if (start.mode === 'gamer') return start;
  const { lanterns, seeds, sparks } = world.entities;
  const { sparks: carried, sparkTaken, kindled, ...rest } = start;
  const lantern = start.checkpoint === null ? null : lanterns[start.checkpoint];
  const taken = start.taken.map((index) => seeds[index]?.id);
  const sparkIds = (sparkTaken ?? []).map((index) => sparks[index]?.id);
  const kindledIds = (kindled ?? []).map((index) => lanterns[index]?.id);
  if (lantern === undefined || [...taken, ...sparkIds, ...kindledIds].includes(undefined)) throw new RangeError('the replay start is from another world');
  return {
    ...rest,
    checkpoint: lantern?.id ?? null,
    powers: powersJson(start.powers),
    taken,
    ...(carried ? { sparks: carried } : {}),
    ...(sparkIds.length > 0 ? { sparkTaken: sparkIds } : {}),
    ...(kindledIds.length > 0 ? { kindled: kindledIds } : {}),
  };
}

/** Version 2. `world` is the world that `replay.world` names. */
export function stringifyReplay(replay: Replay, world: World): string {
  const { tuning, start, frames } = replay;
  return JSON.stringify({ version: 2, world: replay.world, tuning, start: startJson(start, world), frames: encodeFrames(frames) });
}
