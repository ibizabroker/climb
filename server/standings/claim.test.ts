import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { seedsInClimb } from '../../src/standings/verify.js';
import { BIOME_FLOORS, SEEDS_IN_CLIMB } from './claim.js';

const stepsOf = (biome: number): number => {
  const replay = JSON.parse(readFileSync(new URL(`../../scripts/replays/biome-${biome}-clear.json`, import.meta.url), 'utf8')) as { frames: number[][] };
  return replay.frames.reduce((sum, row) => sum + row[0]!, 0);
};

describe('the claim bounds', () => {
  it('floors each biome at half the steps of the clear route through it', () => {
    expect(BIOME_FLOORS).toEqual([1, 2, 3].map((biome) => Math.floor(stepsOf(biome) / 2)));
  });

  it('counts the seeds the climb has, which the Function cannot load the worlds to count', () => {
    expect(SEEDS_IN_CLIMB).toBe(seedsInClimb());
  });
});
