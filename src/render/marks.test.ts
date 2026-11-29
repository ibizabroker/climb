import { Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { cullMarks, WAKE_REACH, type LiveMarks } from './marks';
import { MARKS } from './wake';

const smoothstep = (x: number) => {
  const t = Math.min(1, Math.max(0, x / 0.25));
  return t * t * (3 - 2 * t);
};

/** The wake and flare at `p` as the terrain lit them from every mark, before culling. */
function everyMark(marks: readonly Vector4[], px: number, py: number, now: number): [number, number] {
  let [wake, flare] = [0, 0];
  for (const m of marks) {
    const age = now - m.z;
    const dist2 = (px - m.x) ** 2 + (py - m.y) ** 2;
    const strong = m.w >= 1.5 ? 1 : 0;
    wake += m.w * Math.exp(-age * 0.11) * smoothstep(age + 0.05) * Math.exp(-dist2 * 0.18);
    wake += strong * Math.exp(-((Math.sqrt(dist2) - age * 4) ** 2) * 1.5) * Math.exp(-age * 0.9) * 1.5;
    flare += strong * m.w * Math.exp(-dist2 * 0.25) * Math.exp(-age * 2.2);
  }
  return [1 - Math.exp(-wake * 0.45), flare];
}

/** The same, as the terrain shader loops over the live marks. */
function liveMarks(live: LiveMarks, px: number, py: number): [number, number] {
  let [wake, flare] = [0, 0];
  for (const [i, m] of live.value.slice(0, live.count).entries()) {
    const dist2 = (px - m.x) ** 2 + (py - m.y) ** 2;
    if (i < live.rings) {
      const age = m.z;
      wake += m.w * Math.exp(-age * 0.11) * smoothstep(age + 0.05) * Math.exp(-dist2 * 0.18);
      wake += Math.exp(-((Math.sqrt(dist2) - age * 4) ** 2) * 1.5) * Math.exp(-age * 0.9) * 1.5;
      flare += m.w * Math.exp(-dist2 * 0.25) * Math.exp(-age * 2.2);
    } else {
      if (m.y > py + WAKE_REACH) break;
      wake += m.z * Math.exp(-dist2 * 0.18);
    }
  }
  return [1 - Math.exp(-wake * 0.45), flare];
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
    let worst = 0;
    for (let y = 40; y <= 80; y += 0.5) {
      for (let x = 0; x <= 18; x += 0.5) {
        const [wake, flare] = everyMark(marks, x, y, now);
        const [liveWake, liveFlare] = liveMarks(culled, x, y);
        worst = Math.max(worst, Math.abs(wake - liveWake), Math.abs(flare - liveFlare));
      }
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
