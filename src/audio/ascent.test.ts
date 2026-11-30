import { describe, expect, it } from 'vitest';
import { createAscent } from './ascent';

type Step = readonly [height: number, section: string | null];

const chimesOf = (steps: readonly Step[], ascent = createAscent()) =>
  steps.flatMap(([height, section]) => (ascent.reach(height, section) ? [section] : []));

describe('createAscent', () => {
  it('chimes each section once on the way up', () => {
    expect(chimesOf([[0, null], [0.2, 'b'], [0.4, null], [0.5, 'c'], [0.7, 'd']])).toEqual(['b', 'c', 'd']);
  });

  it('stays quiet falling into a section, on the respawn back into it, and on climbing back up', () => {
    expect(chimesOf([[0.5, 'c'], [0.7, 'd'], [0.8, null], [0.68, 'c'], [0.6, null], [0.45, 'c'], [0.7, 'd'], [0.9, 'e']])).toEqual([
      'c',
      'd',
      'e',
    ]);
  });

  it('chimes once when the player hops back and forth on a seam, even past their old high', () => {
    expect(chimesOf([[0.5, 'c'], [0.51, null], [0.49, 'b'], [0.52, 'c'], [0.48, 'b'], [0.53, 'c']])).toEqual(['c']);
  });

  it('stays quiet falling into a section below a mid-climb spawn', () => {
    expect(chimesOf([[0.7, null], [0.6, 'c'], [0.8, 'e']])).toEqual(['e']);
  });

  it('chimes again in a new run', () => {
    const ascent = createAscent();
    chimesOf([[0.5, 'c']], ascent);
    ascent.reset();
    expect(chimesOf([[0.1, null], [0.5, 'c']], ascent)).toEqual(['c']);
  });
});
