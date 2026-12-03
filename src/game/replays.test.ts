import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import goldens from '../../scripts/replays/goldens.json';
import { unpressableStep } from '../debug/replay-frames';
import { parseReplay } from '../debug/replay-json';
import { DEFAULT_TUNING, TUNING_RANGES } from '../sim/tuning';
import { floatBits, goldenDrift } from './replay-golden';
import { worldNamed } from './worlds';

const DIR = 'scripts/replays';
const replays = Object.fromEntries(
  readdirSync(DIR)
    .filter((file) => file.endsWith('.json') && file !== 'goldens.json' && !file.startsWith('biome-2-'))
    .map((file) => [file.slice(0, -'.json'.length), readFileSync(`${DIR}/${file}`, 'utf8')]),
);
const clear = goldens['test-tower-clear'];

describe('the committed replays', { timeout: 15_000 }, () => {
  it('each end at their golden, to the bit', () => {
    const hint = 'A replay ends somewhere new. If the PR means to move it, run `npm run replays:update` and name each changed golden in the PR body.';
    expect(goldenDrift(goldens, replays), hint).toEqual([]);
  });

  it('can each be played on a keyboard', () => {
    const faults = Object.entries(replays).flatMap(([name, text]) => {
      const step = unpressableStep(parseReplay(text, worldNamed).replay.frames);
      return step === null ? [] : [`${name}: step ${step} has a press the keys cannot make`];
    });
    expect(faults).toEqual([]);
  });

  it('still end at their golden after a tuning key is added', () => {
    const ranges = TUNING_RANGES as Record<string, unknown>;
    const defaults = DEFAULT_TUNING as unknown as Record<string, number>;
    ranges['futureKey'] = { min: 0, max: 100, step: 1 };
    defaults['futureKey'] = 22;
    try {
      expect(goldenDrift(goldens, replays)).toEqual([]);
    } finally {
      delete ranges['futureKey'];
      delete defaults['futureKey'];
    }
  });

  it('fail by name and field when a run ends one bit away', () => {
    const oneBitOff = { ...goldens, 'test-tower-clear': { ...clear, y: '406f400000000001' } };
    expect(goldenDrift(oneBitOff, replays)).toEqual([
      'test-tower-clear: y is 406f400000000000 (250), and the golden has 406f400000000001 (250.00000000000003)',
    ]);
  });

  it('fail when the jump is 0.001 stronger', () => {
    const replay = JSON.parse(replays['test-tower-clear']!);
    replay.tuning.jumpVelocity += 0.001;
    const [line, ...rest] = goldenDrift({ 'test-tower-clear': clear }, { 'test-tower-clear': JSON.stringify(replay) });
    expect(line).toMatch(/^test-tower-clear: /);
    expect(rest).toEqual([]);
  });

  it('fail when a run strays and still ends in the same place', () => {
    const strayed = { ...goldens, 'test-tower-clear': { ...clear, path: '0000000000000000' } };
    expect(goldenDrift(strayed, replays)).toEqual([
      `test-tower-clear: path is "${clear.path}", and the golden has "0000000000000000"`,
    ]);
  });

  it('fail on a replay without a golden and a golden without a replay', () => {
    const { 'test-tower-clear': text } = replays;
    expect(goldenDrift({ gone: clear }, { new: text! })).toEqual(['gone: has a golden and no replay file', 'new: has no golden']);
  });
});

describe('floatBits', () => {
  it('tells apart floats that compare equal or print alike', () => {
    expect(floatBits(0)).not.toBe(floatBits(-0));
    expect(floatBits(0.1 + 0.2)).not.toBe(floatBits(0.3));
    expect(floatBits(250)).toBe('406f400000000000');
  });
});
