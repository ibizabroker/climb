import { describe, expect, it } from 'vitest';
import { ambienceAt } from './ambience';

describe('ambienceAt', () => {
  it('grows louder and windier with height, and the cave fades', () => {
    for (let tenth = 0; tenth < 10; tenth++) {
      const low = ambienceAt(tenth / 10);
      const high = ambienceAt((tenth + 1) / 10);
      expect(high.wind + high.cave).toBeGreaterThan(low.wind + low.cave);
      expect(high.wind).toBeGreaterThan(low.wind);
      expect(high.cave).toBeLessThan(low.cave);
    }
  });

  it('holds still outside the level and stays quiet under the music', () => {
    expect(ambienceAt(-1)).toEqual(ambienceAt(0));
    expect(ambienceAt(3)).toEqual(ambienceAt(1));
    expect(ambienceAt(1).wind + ambienceAt(1).cave).toBeLessThan(0.1);
  });
});
