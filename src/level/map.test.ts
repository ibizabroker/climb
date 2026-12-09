import { describe, expect, it } from 'vitest';
import { worldOf } from '../sim/world';
import { mapOf, MAP_SCALE } from './map';
import { loadWorld, WORLDS, type WorldId } from './worlds';

function rgbAt(image: ReturnType<typeof mapOf>, tileX: number, tileY: number, worldHeight: number): number[] {
  const x = Math.floor((tileX + 0.5) * MAP_SCALE);
  const y = Math.floor((worldHeight - tileY - 0.5) * MAP_SCALE);
  const i = (y * image.width + x) * 4;
  return [...image.rgba.subarray(i, i + 3)];
}

describe('mapOf', () => {
  it('is world height times the map scale tall for every world', () => {
    for (const id of (Object.keys(WORLDS) as WorldId[]).filter((id) => !/^biome-[23]/.test(id))) {
      const world = loadWorld(id);
      expect([id, mapOf(world).height]).toEqual([id, world.height * MAP_SCALE]);
    }
  });

  it('colours each tile kind apart', () => {
    const world = worldOf({ id: 't', width: 8, rows: ['#......#', '#L^=hf*#', '#S.....#', '########'] });
    const image = mapOf(world);
    const colours = [1, 2, 3, 4, 5, 6].map((x) => rgbAt(image, x, 2, world.height).join());
    expect(new Set([...colours, rgbAt(image, 0, 0, world.height).join(), rgbAt(image, 2, 3, world.height).join()]).size).toBe(8);
    expect(rgbAt(image, 1, 2, world.height)).toEqual([0x52, 0xff, 0xc6]);
  });

  it('colours each Biome 2 tile apart: a socket, a spark, the glide shrine, and each side of wind', () => {
    const world = worldOf({ id: 't', width: 8, rows: ['#......#', '#lkG<>D#', '#S.....#', '########'] });
    const image = mapOf(world);
    const colours = [1, 2, 3, 4, 5, 6].map((x) => rgbAt(image, x, 2, world.height).join());
    expect(new Set([...colours, rgbAt(image, 6, 1, world.height).join(), rgbAt(image, 0, 0, world.height).join()]).size).toBe(8);
  });
});
