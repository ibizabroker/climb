import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { unpressableStep } from '../../debug/replay-frames';
import { parseReplay } from '../../debug/replay-json';
import { loadWorld } from '../../level/worlds';
import { playReplay } from '../../sim/replay';
import { DEFAULT_TUNING, TUNING_RANGES } from '../../sim/tuning';
import { goldenDrift } from '../replay-golden';
import { worldNamed } from '../worlds';

const DIR = 'scripts/replays';
const GOLDEN = '.golden.json';
const files = readdirSync(DIR).filter((file) => file.startsWith('biome-2-') && file.endsWith('.json'));
const read = (file: string) => readFileSync(`${DIR}/${file}`, 'utf8');
const replays = Object.fromEntries(files.filter((f) => !f.endsWith(GOLDEN)).map((f) => [f.slice(0, -'.json'.length), read(f)]));
const goldens = Object.fromEntries(files.filter((f) => f.endsWith(GOLDEN)).map((f) => [f.slice(0, -GOLDEN.length), JSON.parse(read(f))]));

describe("Biome 2's committed replays", { timeout: 60_000 }, () => {
  it('each end at the golden beside it, to the bit', () => {
    const hint = 'A replay ends somewhere new. If the PR means to move it, run `npm run replays:update -- biome-2` and name each changed golden in the PR body.';
    expect(goldenDrift(goldens, replays), hint).toEqual([]);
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

  it('take both of their section\'s seeds on each secrets run', () => {
    const world = loadWorld('biome-2');
    const short = world.entities.sections.flatMap(({ id, bottom, top }) => {
      const end = playReplay(parseReplay(replays[`biome-2-${id.slice(1)}-secrets`]!, worldNamed).replay, world).at(-1)!;
      const taken = world.entities.seeds.filter((seed) => seed.pos.y >= bottom && seed.pos.y < top && end.taken[seed.index]);
      return taken.length === 2 ? [] : [`${id}: ${taken.length} seeds`];
    });
    expect(short).toEqual([]);
  });

  it('each play in Biome 2', () => {
    expect(Object.entries(replays).filter(([, text]) => JSON.parse(text).world !== 'biome-2').map(([name]) => name)).toEqual([]);
  });

  it('can each be played on a keyboard', () => {
    const faults = Object.entries(replays).flatMap(([name, text]) => {
      const step = unpressableStep(parseReplay(text, worldNamed).replay.frames);
      return step === null ? [] : [`${name}: step ${step} has a press the keys cannot make`];
    });
    expect(faults).toEqual([]);
  });
});
