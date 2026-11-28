import { describe, expect, it } from 'vitest';
import { UMBO } from '../art/umbo/spec';
import type { PartId } from '../rig/transforms';
import { ATLAS_PX_PER_UNIT, ATLAS_SIZE, atlasSvg, packAtlas, paletteNamed } from './umbo-atlas';

const drawings = Object.fromEntries(
  UMBO.parts.map(({ id }) => [id, `<svg viewBox="0 0 1 1"><rect fill="#7A6CF0" stroke="#fff" id="${id}"/></svg>`]),
) as Record<PartId, string>;

describe('Umbo atlas', () => {
  it('gives every part a cell of its own size, inside the atlas, apart from every other', () => {
    const cells = Object.values(packAtlas());
    expect(cells).toHaveLength(UMBO.parts.length);
    for (const [i, a] of cells.entries()) {
      expect(a.x).toBeGreaterThan(0);
      expect(a.y).toBeGreaterThan(0);
      expect(a.x + a.width).toBeLessThan(ATLAS_SIZE);
      expect(a.y + a.height).toBeLessThan(ATLAS_SIZE);
      for (const b of cells.slice(i + 1)) {
        const apart = a.x + a.width < b.x || b.x + b.width < a.x || a.y + a.height < b.y || b.y + b.height < a.y;
        expect(apart).toBe(true);
      }
    }
    const { bounds } = UMBO.parts[0];
    expect(packAtlas().halo.width).toBe((bounds[2] - bounds[0]) * ATLAS_PX_PER_UNIT);
  });

  it('draws every part once, recoloured from the drawn palette to the one asked for', () => {
    const layout = packAtlas();
    const ember = atlasSvg(drawings, layout, UMBO.palettes.ember);
    expect(ember.match(/<rect /g)).toHaveLength(UMBO.parts.length);
    expect(ember).not.toMatch(/#7a6cf0/i);
    expect(ember).toContain(`fill="${UMBO.palettes.ember.capTop}" stroke="#fff"`);
    expect(atlasSvg(drawings, layout, UMBO.palettes.violet)).toMatch(/#7a6cf0/i);
  });

  it('reads a palette by name and falls back to the drawn one', () => {
    expect(paletteNamed('ember')).toBe(UMBO.palettes.ember);
    expect(paletteNamed('foxglove')).toBe(UMBO.palettes.foxglove);
    expect(paletteNamed(null)).toBe(UMBO.palettes.violet);
    expect(paletteNamed('toString')).toBe(UMBO.palettes.violet);
  });
});
