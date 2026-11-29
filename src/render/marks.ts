import type { Vector4 } from 'three';

/** Past this many tiles a mark's glow is below a thousandth of one 8-bit step, so the terrain stops looking. */
export const WAKE_REACH = 8;
/** Seconds a strong mark's ring runs before it is too faint to see. */
const RING_LIFE = 10;
/** A mark this strong or stronger sends a ring and makes nearby fungi flare. */
const RING_STRENGTH = 1.5;
/** A mark whose glow has faded below this lights nothing. */
const FADED = 1e-4;

/**
 * What the terrain draws of the wake this frame, in `value`: first `rings` strong young marks as x, y, age and
 * strength, then the rest of the first `count` as x, y and glow, in height order.
 */
export interface LiveMarks {
  readonly value: Vector4[];
  count: number;
  rings: number;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Fills `live` with the marks that can still light a pixel between heights `bottom` and `top`. Each mark's fade
 * is worked out here once rather than in every pixel, and the height order lets a pixel stop at the first mark
 * out of reach above it, so a still Umbo or a long climb costs no more than a short one.
 */
export function cullMarks(marks: readonly Vector4[], now: number, bottom: number, top: number, live: LiveMarks): void {
  let count = 0;
  for (const ring of [true, false]) {
    for (const m of marks) {
      const age = now - m.z;
      if (m.w <= 0 || (m.w >= RING_STRENGTH && age < RING_LIFE) !== ring) continue;
      const glow = m.w * Math.exp(-age * 0.11) * smoothstep(0, 0.25, age + 0.05);
      if (!ring && glow < FADED) continue;
      const reach = ring ? Math.max(WAKE_REACH, age * 4 + 3) : WAKE_REACH;
      if (m.y + reach < bottom || m.y - reach > top) continue;
      live.value[count++]?.set(m.x, m.y, ring ? age : glow, ring ? m.w : 0);
    }
    if (ring) live.rings = count;
  }
  for (let i = live.rings + 1; i < count; i++) {
    const m = live.value[i];
    let j = i;
    for (; j > live.rings && m && (live.value[j - 1]?.y ?? 0) > m.y; j--) live.value[j] = live.value[j - 1] ?? m;
    if (m) live.value[j] = m;
  }
  live.count = count;
}
