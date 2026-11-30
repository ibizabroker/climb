import { parseReplay } from '../debug/replay-json';
import { TEST_TOWER } from '../level/chunks/test-tower';
import { playReplay } from '../sim/replay';
import type { PlayerMode } from '../sim/types';
import { worldOf } from '../sim/world';

/** The end of one replay. Every float is the 16 hex digits of its bits, so two goldens are equal only when the runs end equal to the bit. */
export interface ReplayGolden {
  readonly steps: number;
  readonly x: string;
  readonly y: string;
  readonly vx: string;
  readonly vy: string;
  readonly mode: PlayerMode['kind'];
  readonly deaths: number;
  /** The highest the feet reached. */
  readonly highest: string;
  /** A digest of every step's position and velocity bits. It catches a run that strays and still ends in the same place. */
  readonly path: string;
}

const scratch = new DataView(new ArrayBuffer(8));

export function floatBits(value: number): string {
  scratch.setFloat64(0, value);
  return scratch.getBigUint64(0).toString(16).padStart(16, '0');
}

/** Two chained 32-bit FNV-1a hashes, one fed the high word of each float and one the low word. */
function digest(floats: Iterable<number>): string {
  let high = 0x811c9dc5;
  let low = 0x811c9dc5;
  for (const value of floats) {
    scratch.setFloat64(0, value);
    high = Math.imul(high ^ scratch.getUint32(0), 0x01000193);
    low = Math.imul(low ^ scratch.getUint32(4) ^ (high >>> 15), 0x01000193);
  }
  return [high, low].map((word) => (word >>> 0).toString(16).padStart(8, '0')).join('');
}

const TOWER = worldOf(TEST_TOWER);

/** Plays one replay file's text to its end. Every committed replay runs in the test tower. */
export function goldenOf(json: string): ReplayGolden {
  const trace = playReplay(parseReplay(json, TOWER), TOWER);
  const last = trace.at(-1);
  if (!last) throw new Error('the replay has no frames');
  let deaths = 0;
  let highest = -Infinity;
  let wasDead = false;
  for (const { pos, mode } of trace) {
    const dead = mode.kind === 'dead';
    if (dead && !wasDead) deaths++;
    wasDead = dead;
    highest = Math.max(highest, pos.y);
  }
  return {
    steps: trace.length,
    x: floatBits(last.pos.x),
    y: floatBits(last.pos.y),
    vx: floatBits(last.vel.x),
    vy: floatBits(last.vel.y),
    mode: last.mode.kind,
    deaths,
    highest: floatBits(highest),
    path: digest(trace.flatMap(({ pos, vel }) => [pos.x, pos.y, vel.x, vel.y])),
  };
}
