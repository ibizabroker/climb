import { describe, expect, it } from 'vitest';
import { stepRun } from '../../sim/run';
import { NEW_CLIMB, startRun, type RunState } from '../../sim/run-types';
import { DEFAULT_TUNING } from '../../sim/tuning';
import { IDLE_FRAME, type InputFrame, type Side, type Vec2 } from '../../sim/types';
import type { World } from '../../sim/world';
import { loadWorld } from '../worlds';

const world = loadWorld('proving-wind');
const still: World = { ...world, entities: { ...world.entities, winds: [] } };
const noPod: World = { ...world, entities: { ...world.entities, potions: [] } };

interface Room {
  readonly lantern: number | null;
  readonly way: Side;
  readonly landed: (feet: Vec2) => boolean;
}

const TAILWIND: Room = { lantern: null, way: 1, landed: (p) => p.y === 6 && p.x > 11 };
const FEATHER: Room = { lantern: 0, way: -1, landed: (p) => p.y === 18 && p.x < 3 };
const HEADWIND: Room = { lantern: 1, way: 1, landed: (p) => p.y === 32 && p.x > 9 };

const frame = (move: -1 | 0 | 1, jump: boolean, jumpPressed: boolean, dash = false): InputFrame => ({ ...IDLE_FRAME, move, jumpHeld: jump, jumpPressed, dashHeld: dash, dashPressed: dash });

/** Every script of a walk toward the gap, a jump, a hold with or without steering, and an optional dash, holding the way after. */
function* scripts(way: Side, dash: boolean): Generator<InputFrame[]> {
  for (let walk = 0; walk <= 40; walk += 2) {
    for (const hold of [0, 6, 12, 20, 30, 80]) {
      for (const air of [way, 0] as const) {
        for (const dashAt of dash ? [0, 10, 20, 30, 45] : [null]) {
          const frames: InputFrame[] = [];
          for (let i = 0; i < walk; i++) frames.push(frame(way, false, false));
          frames.push(frame(way, true, true));
          for (let i = 0; i < 300; i++) frames.push(frame(i < hold ? air : way, i < hold, false, i === dashAt));
          yield frames;
        }
      }
    }
  }
}

/** How many scripts carry Umbo from the room's start to stand across its gap. */
function crossings(level: World, room: Room, dash = false): number {
  let count = 0;
  for (const frames of scripts(room.way, dash)) {
    let run: RunState = startRun(level, { ...NEW_CLIMB, checkpoint: room.lantern === null ? null : level.entities.lanterns[room.lantern]!.index });
    for (const f of frames) {
      run = stepRun(run, f, level, DEFAULT_TUNING);
      if (run.phase.kind !== 'playing') break;
      if (run.player.mode.kind === 'grounded' && room.landed(run.player.pos)) {
        count++;
        break;
      }
    }
  }
  return count;
}

describe('proving-wind', () => {
  it('has a gap that no jump crosses in still air and many cross with the tailwind', () => {
    expect(crossings(still, TAILWIND)).toBe(0);
    expect(crossings(world, TAILWIND)).toBeGreaterThan(50);
  });

  it('has a pit that neither Feather in still air nor the tailwind alone crosses, and Feather in the tailwind does', () => {
    expect(crossings(still, FEATHER)).toBe(0);
    expect(crossings(noPod, FEATHER)).toBe(0);
    expect(crossings(world, FEATHER)).toBeGreaterThan(50);
  });

  it('has a gap that a jump crosses in still air, no jump crosses in the headwind, and a jump and a dash do', () => {
    expect(crossings(still, HEADWIND)).toBeGreaterThan(10);
    expect(crossings(world, HEADWIND)).toBe(0);
    expect(crossings(world, HEADWIND, true)).toBeGreaterThan(50);
  });
});
