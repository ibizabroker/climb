import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { unpressableStep } from '../../debug/replay-frames';
import { parseReplay } from '../../debug/replay-json';
import { playReplay } from '../../sim/replay';
import { goldenDrift } from '../replay-golden';
import { worldNamed } from '../worlds';

const read = (file: string) => readFileSync(`scripts/replays/${file}`, 'utf8');

it('climbs Biome 3 from the gate to the crown without a death, on keys a hand can press, to the bit', () => {
  const clear = read('biome-3-clear.json');
  const golden = JSON.parse(read('biome-3-clear.golden.json'));
  expect(goldenDrift({ clear: golden }, { clear }), 'If the change means to move the climb, run `npm run replays:update -- biome-3`.').toEqual([]);
  const { replay, world } = parseReplay(clear, worldNamed);
  expect([golden.deaths, unpressableStep(replay.frames), playReplay(replay, world).at(-1)!.finishedAt]).toEqual([0, null, expect.any(Number)]);
});
