import { Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { liveMarks, RING_LIFE, RING_STRENGTH, WAKE_REACH } from './marks';
import { MARKS } from './wake';

/** The terrain shader's wake sum at `p`, over marks it does not skip. */
function wakeAt(marks: readonly Vector4[], px: number, py: number, now: number, skip: boolean): number {
  let wake = 0;
  for (const m of marks) {
    const age = now - m.z;
    const dist2 = (px - m.x) ** 2 + (py - m.y) ** 2;
    if (skip && dist2 > WAKE_REACH ** 2 && (m.w < RING_STRENGTH || age > RING_LIFE)) continue;
    const dist = Math.sqrt(dist2);
    const ring = m.w >= RING_STRENGTH ? 1 : 0;
    const t = Math.min(1, Math.max(0, (age + 0.05) / 0.25));
    wake += m.w * Math.exp(-age * 0.11) * t * t * (3 - 2 * t) * Math.exp(-dist2 * 0.18);
    wake += ring * Math.exp(-((dist - age * 4) ** 2) * 1.5) * Math.exp(-age * 0.9) * 1.5;
    wake += ring * m.w * Math.exp(-dist2 * 0.25) * Math.exp(-age * 2.2);
  }
  return 1 - Math.exp(-wake * 0.45);
}

function climb(now: number): Vector4[] {
  const strengths = [1, 1, 1, 2.4, 1, 2.2, 1, 1.3, 0.7];
  return Array.from({ length: MARKS }, (_, i) => new Vector4(2 + ((i * 7) % 15), i * 1.3, now - (MARKS - i) * 0.9, strengths[i % strengths.length] ?? 1));
}

describe('liveMarks', () => {
  it('lights the view exactly as every mark would', () => {
    const now = 100;
    const marks = climb(now);
    const out = Array.from({ length: MARKS }, () => new Vector4());
    const count = liveMarks(marks, now, 40, 80, out);
    const live = out.slice(0, count);
    let worst = 0;
    for (let y = 40; y <= 80; y += 0.5) {
      for (let x = 0; x <= 18; x += 0.5) worst = Math.max(worst, Math.abs(wakeAt(marks, x, y, now, false) - wakeAt(live, x, y, now, true)));
    }
    expect(worst).toBeLessThan(0.5 / 255);
    expect(count).toBeLessThan(MARKS);
  });

  it('drops unused, faded and far marks, and keeps a young ring that reaches the view', () => {
    const now = 200;
    const marks = [
      new Vector4(0, -100, -100, 0),
      new Vector4(5, 50, now - 120, 1),
      new Vector4(5, 0, now - 1, 1),
      new Vector4(5, 30, now - 4, 2.4),
      new Vector4(5, 50, now - 1, 1),
    ];
    const out = Array.from({ length: MARKS }, () => new Vector4());
    const count = liveMarks(marks, now, 45, 60, out);
    expect(out.slice(0, count).map((m) => m.y)).toEqual([30, 50]);
  });
});
