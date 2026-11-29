import type { Vector4 } from 'three';

/** Past this many tiles a mark's glow is below a thousandth of one 8-bit step, so the terrain skips it. */
export const WAKE_REACH = 8;
/** Seconds a strong mark's ring runs before it is too faint to see. */
export const RING_LIFE = 8;
/** A mark this strong or stronger sends a ring and makes nearby fungi flare. */
export const RING_STRENGTH = 1.5;
/** A mark whose glow has faded below this lights nothing. */
const FADED = 1e-4;

/** The marks the terrain draws: the first `count` of `value`, the `rings` marks with a running ring first, the rest by height. */
export interface LiveMarks {
  readonly value: Vector4[];
  count: number;
  rings: number;
}

/**
 * Copies into `live` the marks that can still light a pixel between heights `bottom` and `top`. The rest go
 * in height order, so a terrain pixel stops at the first mark more than WAKE_REACH above it: a still Umbo or a
 * long climb costs no more than a short one.
 */
export function cullMarks(marks: readonly Vector4[], now: number, bottom: number, top: number, live: LiveMarks): void {
  let rings = 0;
  let count = 0;
  for (const ring of [true, false]) {
    for (const m of marks) {
      const age = now - m.z;
      if (m.w <= 0 || (m.w >= RING_STRENGTH && age < RING_LIFE) !== ring) continue;
      if (!ring && m.w * Math.exp(-age * 0.11) < FADED) continue;
      const reach = ring ? Math.max(WAKE_REACH, age * 4 + 3) : WAKE_REACH;
      if (m.y + reach < bottom || m.y - reach > top) continue;
      live.value[count++]?.copy(m);
    }
    if (ring) rings = count;
  }
  for (let i = rings + 1; i < count; i++) {
    const m = live.value[i];
    let j = i;
    for (; j > rings && m && (live.value[j - 1]?.y ?? 0) > m.y; j--) live.value[j] = live.value[j - 1] ?? m;
    if (m) live.value[j] = m;
  }
  live.count = count;
  live.rings = rings;
}
