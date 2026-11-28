import type { Rect } from '../sim/types';

/** Flat-shaded triangles over the solids, three vertices each, with a relief normal and a shade per triangle. */
export interface Facets {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly shades: Float32Array;
}

export type EdgeSide = 'top' | 'bottom' | 'left' | 'right';

/** A run of solid boundary with open space on its `side`, in tiles. */
export interface Edge {
  readonly side: EdgeSide;
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
}

const JITTER = 0.34;
const RELIEF = 0.55;

/** A deterministic hash of a lattice point to 0..1, so the terrain looks the same on every load. */
function hash(i: number, j: number, salt: number): number {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(salt, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The solid tiles. Solids sit on whole tiles, so their union is a set of unit cells. */
function cellsOf(solids: readonly Rect[]): { has: (x: number, y: number) => boolean; cells: [number, number][] } {
  const set = new Set<string>();
  const cells: [number, number][] = [];
  for (const { left, bottom, right, top } of solids) {
    for (let y = bottom; y < top; y++) {
      for (let x = left; x < right; x++) {
        const key = `${x},${y}`;
        if (!set.has(key)) cells.push([x, y]);
        set.add(key);
      }
    }
  }
  return { has: (x, y) => set.has(`${x},${y}`), cells };
}

export function facets(solids: readonly Rect[]): Facets {
  const { has, cells } = cellsOf(solids);
  const inner = (i: number, j: number) => has(i, j) && has(i - 1, j) && has(i, j - 1) && has(i - 1, j - 1);
  const vertex = (i: number, j: number): [number, number, number] =>
    inner(i, j)
      ? [i + (hash(i, j, 1) - 0.5) * JITTER, j + (hash(i, j, 2) - 0.5) * JITTER, hash(i, j, 3) * RELIEF]
      : [i, j, 0];

  const positions = new Float32Array(cells.length * 18);
  const normals = new Float32Array(cells.length * 18);
  const shades = new Float32Array(cells.length * 6);
  let t = 0;
  const triangle = (a: number[], b: number[], c: number[], shade: number) => {
    const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
    const v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const length = Math.hypot(n[0]!, n[1]!, n[2]!) * Math.sign(n[2]!);
    [a, b, c].forEach((p, k) => {
      positions.set([p[0]!, p[1]!, 0], (t * 3 + k) * 3);
      normals.set([n[0]! / length, n[1]! / length, n[2]! / length], (t * 3 + k) * 3);
      shades[t * 3 + k] = shade;
    });
    t++;
  };
  for (const [x, y] of cells) {
    const [p00, p10, p11, p01] = [vertex(x, y), vertex(x + 1, y), vertex(x + 1, y + 1), vertex(x, y + 1)];
    if (hash(x, y, 4) < 0.5) {
      triangle(p00, p10, p11, hash(x, y, 5));
      triangle(p00, p11, p01, hash(x, y, 6));
    } else {
      triangle(p00, p10, p01, hash(x, y, 5));
      triangle(p10, p11, p01, hash(x, y, 6));
    }
  }
  return { positions, normals, shades };
}

const STEP: Readonly<Record<EdgeSide, readonly [number, number]>> = {
  top: [0, 1],
  bottom: [0, -1],
  left: [-1, 0],
  right: [1, 0],
};

/** Every boundary run of the solids' union that faces open space inside `width`, merged along its line. */
export function edges(solids: readonly Rect[], width: number): Edge[] {
  const { has, cells } = cellsOf(solids);
  const open = (x: number, y: number) => x >= 0 && x < width && !has(x, y);
  const runs = new Map<string, number[]>();
  for (const [x, y] of cells) {
    for (const side of Object.keys(STEP) as EdgeSide[]) {
      const [dx, dy] = STEP[side];
      if (!open(x + dx, y + dy)) continue;
      const horizontal = dy !== 0;
      const line = horizontal ? y + Math.max(dy, 0) : x + Math.max(dx, 0);
      const key = `${side}:${line}`;
      const run = runs.get(key) ?? [];
      run.push(horizontal ? x : y);
      runs.set(key, run);
    }
  }
  const out: Edge[] = [];
  for (const [key, starts] of runs) {
    const [side, lineText] = key.split(':') as [EdgeSide, string];
    const line = Number(lineText);
    const horizontal = side === 'top' || side === 'bottom';
    const sorted = [...new Set(starts)].sort((a, b) => a - b);
    let first = sorted[0]!;
    for (let k = 1; k <= sorted.length; k++) {
      const at = sorted[k];
      if (at === sorted[k - 1]! + 1) continue;
      const last = sorted[k - 1]! + 1;
      out.push(
        horizontal
          ? { side, from: [first, line], to: [last, line] }
          : { side, from: [line, first], to: [line, last] },
      );
      if (at !== undefined) first = at;
    }
  }
  return out;
}
