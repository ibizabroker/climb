import type { Vector4 } from 'three';

/** Past this many tiles a mark's glow is below a thousandth of one 8-bit step, so the terrain skips it. */
export const WAKE_REACH = 8;
/** Seconds a strong mark's ring runs before it is too faint to see. */
export const RING_LIFE = 8;
/** A mark this strong or stronger sends a ring and makes nearby fungi flare. */
export const RING_STRENGTH = 1.5;
/** A mark whose glow has faded below this lights nothing. */
const FADED = 1e-4;

/**
 * Copies into `out` the marks that can still light a pixel between heights `bottom` and `top`, in order, and
 * returns how many. The terrain loops over only these, so a still Umbo or a long climb costs no more than a short one.
 */
export function liveMarks(marks: readonly Vector4[], now: number, bottom: number, top: number, out: Vector4[]): number {
  let count = 0;
  for (const m of marks) {
    const age = now - m.z;
    const ring = m.w >= RING_STRENGTH && age < RING_LIFE;
    if (m.w <= 0 || (!ring && m.w * Math.exp(-age * 0.11) < FADED)) continue;
    const reach = ring ? Math.max(WAKE_REACH, age * 4 + 3) : WAKE_REACH;
    if (m.y + reach < bottom || m.y - reach > top) continue;
    out[count++]?.copy(m);
  }
  return count;
}
