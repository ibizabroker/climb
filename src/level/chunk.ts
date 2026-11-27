import type { Rect, Vec2 } from '../sim/types';

export interface Chunk {
  readonly id: string;
  readonly width: number;
  /** Top row first. `#` is solid, `.` is empty, and `S` is the spawn. */
  readonly rows: readonly string[];
}

export interface Level {
  readonly solids: readonly Rect[];
  /** Bottom-centre of the `S` tile. */
  readonly spawn: Vec2;
  readonly height: number;
}

interface Run {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

export function parseChunk(chunk: Chunk): Level {
  const height = chunk.rows.length;
  let spawn: Vec2 | null = null;
  const solids: Rect[] = [];
  let open: Run[] = [];

  chunk.rows.forEach((row, index) => {
    if (row.length !== chunk.width) {
      throw new Error(
        `chunk ${chunk.id}: row ${index} is ${row.length} wide, expected ${chunk.width}`,
      );
    }
    const bottom = height - 1 - index;
    const runs: Run[] = [];
    let start = -1;
    for (let x = 0; x <= row.length; x++) {
      const tile = row[x];
      const solid = tile === '#';
      if (tile === 'S') {
        if (spawn) throw new Error(`chunk ${chunk.id}: more than one spawn`);
        spawn = { x: x + 0.5, y: bottom };
      } else if (tile !== undefined && tile !== '#' && tile !== '.') {
        throw new Error(`chunk ${chunk.id}: unknown tile '${tile}' at row ${index}, column ${x}`);
      }
      if (solid && start < 0) start = x;
      if (!solid && start >= 0) {
        runs.push({ left: start, right: x, bottom, top: bottom + 1 });
        start = -1;
      }
    }

    // Rows go top to bottom, so a run below grows the open run above it downward.
    const next: Run[] = [];
    for (const run of runs) {
      const above = open.find((o) => o.left === run.left && o.right === run.right);
      if (above) {
        above.bottom = run.bottom;
        next.push(above);
      } else {
        next.push(run);
      }
    }
    for (const o of open) if (!next.includes(o)) solids.push(o);
    open = next;
  });
  solids.push(...open);

  if (!spawn) throw new Error(`chunk ${chunk.id}: no spawn`);
  return { solids, spawn, height };
}
