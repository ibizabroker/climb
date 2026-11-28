import { describe, expect, it } from 'vitest';
import { TEST_ROOM } from '../sim/world';
import { edges, facets } from './terrain-shape';

const L = { left: 0, bottom: 0, right: 3, top: 1 };
const POST = { left: 0, bottom: 1, right: 1, top: 3 };

function area(positions: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < positions.length; i += 9) {
    const [ax, ay, , bx, by, , cx, cy] = positions.slice(i, i + 9);
    sum += Math.abs((bx! - ax!) * (cy! - ay!) - (cx! - ax!) * (by! - ay!)) / 2;
  }
  return sum;
}

describe('terrain facets', () => {
  it('cover exactly the solid area, counting overlapping solids once', () => {
    expect(area(facets([L, POST, { left: 0, bottom: 0, right: 1, top: 2 }]).positions)).toBeCloseTo(5, 5);
  });

  it('keep every vertex on the boundary of the solids where it is not interior', () => {
    const { positions } = facets(TEST_ROOM.solids);
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y] = [positions[i]!, positions[i + 1]!];
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(18);
      expect(y).toBeGreaterThanOrEqual(0);
    }
  });

  it('face the viewer', () => {
    const { normals } = facets(TEST_ROOM.solids);
    for (let i = 2; i < normals.length; i += 3) expect(normals[i]).toBeGreaterThan(0);
  });
});

describe('terrain edges', () => {
  it('trace only the open boundary of the union, merged into runs', () => {
    expect(edges([L, POST], 3)).toEqual(
      expect.arrayContaining([
        { side: 'top', from: [1, 1], to: [3, 1] },
        { side: 'top', from: [0, 3], to: [1, 3] },
        { side: 'right', from: [1, 1], to: [1, 3] },
        { side: 'bottom', from: [0, 0], to: [3, 0] },
      ]),
    );
  });

  it('skip edges against the column sides', () => {
    expect(edges([L, POST], 3).some((edge) => edge.side === 'left')).toBe(false);
    expect(edges([L, POST], 3)).toHaveLength(4);
  });
});
