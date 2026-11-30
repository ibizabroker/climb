import { describe, expect, it } from 'vitest';
import { TEST_TOWER } from '../level/chunks/test-tower';
import { worldOf } from '../sim/world';
import { peeperSites, peeperStops } from './peepers';
import { undersideAt } from './rock';

describe('peeperSites', () => {
  const { solids } = worldOf(TEST_TOWER);
  const sites = peeperSites(solids, 18, 9);

  it('places at most the count asked, the same way each time', () => {
    expect(sites).toHaveLength(18);
    expect(peeperSites(solids, 18, 9)).toEqual(sites);
  });

  it('hangs each peeper under a ledge, with open air below it', () => {
    for (const { x, y } of sites) {
      expect(solids.some((r) => r.bottom === y && x > r.left && x < r.right)).toBe(true);
      expect(solids.some((r) => x > r.left && x < r.right && y - 0.5 > r.bottom && y - 0.5 < r.top)).toBe(false);
      expect(y).toBeGreaterThan(2);
    }
  });
});

describe('peeperStops', () => {
  const { solids } = worldOf(TEST_TOWER);
  const sites = peeperSites(solids, 18, 9);
  // The body is an ellipse 0.51 tiles wide and 0.44 tall; its eyes sit 0.085 tiles either side of its middle.
  const across = (x: number, half: number) => Array.from({ length: 41 }, (_, k) => x - half + (k * half) / 20);

  it.each([true, false])('hides the whole body inside the drawn rock and shows the eyes below it, detail %s', (detail) => {
    for (const { x, y } of sites) {
      const { hidden, peek, out } = peeperStops(x, y, detail);
      for (const at of across(x, 0.26)) expect(hidden - 0.221).toBeGreaterThan(undersideAt(at, y, detail));
      for (const at of across(x, 0.12)) {
        expect(peek - 0.08).toBeLessThan(undersideAt(at, y, detail));
        expect(out - 0.08).toBeLessThan(undersideAt(at, y, detail) - 0.08);
      }
      expect(out).toBeLessThan(peek);
      expect(peek).toBeLessThan(hidden);
    }
  });
});
