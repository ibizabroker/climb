import { describe, expect, it } from 'vitest';
import { UMBO } from '../art/umbo/spec';
import { afterimages, type TrailPoint } from './dash-trail';

const D = UMBO.motion.dash;
/** Newest first: a dash moving right one tile a step. */
const dash: TrailPoint[] = Array.from({ length: 20 }, (_, back) => ({ x: 50 - back, y: 6, glow: 1 }));

describe('afterimages', () => {
  it("draws the sheet's afterimages behind a dash, each older one further back and fainter", () => {
    const { glow, images } = afterimages(dash, 1);
    expect(glow).toBe(1);
    expect(images).toHaveLength(D.ghosts);
    for (const [i, image] of images.entries()) {
      expect(image.dx).toBeLessThan(i === 0 ? 0 : images[i - 1]!.dx);
      expect(image.dy).toBe(0);
      expect(image.opacity).toBeCloseTo(0.5 * (1 - (i + 1) / (D.ghosts + 1)), 9);
    }
  });

  it('draws nothing once the glow after a dash has faded', () => {
    expect(afterimages(dash.map((point) => ({ ...point, glow: 0 })), 0.5)).toEqual({ glow: 0, images: [] });
  });

  it('places the afterimages from the same in-between frame as Umbo', () => {
    const half = afterimages(dash, 0.5).images;
    const whole = afterimages(dash, 1).images;
    expect(half.map((image) => image.dx)).toEqual(whole.map((image) => image.dx));
  });
});
