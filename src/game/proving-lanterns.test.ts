import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { loadWorld } from '../level/worlds';
import { runEvents } from '../sim/events';
import { playReplay } from '../sim/replay';
import { startRun } from '../sim/run-types';

const world = loadWorld('proving-lanterns');
const lower = world.entities.lanterns[0]!;

describe('the committed proving-lanterns replay', () => {
  it('lights the lower lantern, dies once off the ledge, and ends standing on that lantern', () => {
    const { replay } = parseReplay(readFileSync('scripts/replays/proving-lanterns.json', 'utf8'), () => world);
    const trace = playReplay(replay, world);
    const events = trace.flatMap((run, i) => runEvents(trace[i - 1] ?? startRun(world, replay.start), run, world));
    expect(events.filter((event) => ['lanternLit', 'died', 'respawned'].includes(event.kind)).map((event) => event.kind)).toEqual([
      'lanternLit',
      'died',
      'respawned',
    ]);
    expect(trace.at(-1)!.player).toMatchObject({ pos: lower.base, mode: { kind: 'grounded' } });
  });
});
