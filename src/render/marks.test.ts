import { Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { cullMarks, RING_LIFE, RING_STRENGTH, WAKE_REACH, type LiveMarks } from './marks';
import { MARKS } from './wake';

/** The terrain shader's wake sum at `p`: over every mark, or as the shader loops over the live ones. */
function wakeAt(marks: readonly Vector4[], px: number, py: number, now: number, rings?: number): number {
  let wake = 0;
  for (const [i, m] of marks.entries()) {
    const age = now - m.z;
    const dist2 = (px - m.x) ** 2 + (py - m.y) ** 2;
    if (rings !== undefined && i >= rings && m.y > py + WAKE_REACH) break;
    if (rings !== undefined && dist2 > WAKE_REACH ** 2 && (m.w < RING_STRENGTH || age > RING_LIFE)) continue;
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
  return Array.from({ length: MARKS }, (_, i) => new Vector4(2 + ((i * 7) % 15), (i < 40 ? i : 80 - i) * 1.3 + 8, now - (MARKS - i) * 0.9, strengths[i % strengths.length] ?? 1));
}

const live = (): LiveMarks => ({ value: Array.from({ length: MARKS }, () => new Vector4()), count: 0, rings: 0 });

describe('cullMarks', () => {
  it('lights the view exactly as every mark would', () => {
    const now = 100;
    const marks = climb(now);
    const culled = live();
    cullMarks(marks, now, 40, 80, culled);
    const drawn = culled.value.slice(0, culled.count);
    let worst = 0;
    for (let y = 40; y <= 80; y += 0.5) {
      for (let x = 0; x <= 18; x += 0.5) worst = Math.max(worst, Math.abs(wakeAt(marks, x, y, now) - wakeAt(drawn, x, y, now, culled.rings)));
    }
    expect(worst).toBeLessThan(0.5 / 255);
    expect(culled.count).toBeLessThan(MARKS);
  });

  it('drops unused, faded and far marks, keeps a young ring that reaches the view, and puts rings first', () => {
    const now = 200;
    const marks = [
      new Vector4(0, -100, -100, 0),
      new Vector4(5, 50, now - 120, 1),
      new Vector4(5, 0, now - 1, 1),
      new Vector4(5, 30, now - 4, 2.4),
      new Vector4(5, 55, now - 1, 1),
      new Vector4(5, 50, now - 1, 1),
    ];
    const culled = live();
    cullMarks(marks, now, 45, 60, culled);
    expect(culled.value.slice(0, culled.count).map((m) => m.y)).toEqual([30, 50, 55]);
    expect(culled.rings).toBe(1);
  });
});
