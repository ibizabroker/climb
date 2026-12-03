import { Box3, type DataTexture, type Mesh, type ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { columnDrawHeight } from '../game/camera';
import { MAX_LEVEL_TILES } from '../level/check';
import { parseChunk } from '../level/chunk';
import { STRESS_TALL } from '../level/chunks/stress-tall';
import { TEST_TOWER } from '../level/chunks/test-tower';
import type { Rect } from '../sim/types';
import { towerBands } from './bands';
import { sharedUniforms } from './glsl';
import { COLUMN_WIDTH } from './layout';
import { QUALITY } from './quality';
import { bakeField, createTerrain, terrainStrips, type Field } from './terrain';

const TEXELS = 4;
const REACH = 1.5;
/** The farthest the shader samples from a pixel it draws, in tiles: its 0.3-tile cross plus a bilinear tap's half texel. */
const TAP = 0.3 + 0.5 / TEXELS;

const tower = parseChunk(TEST_TOWER);
const tall = parseChunk(STRESS_TALL);
const inside = (solids: readonly Rect[], x: number, y: number): boolean =>
  x < 0 || x > COLUMN_WIDTH || y < 0 || solids.some((s) => x > s.left && x < s.right && y > s.bottom && y < s.top);

/** The field's byte at a texel, worked out the slow way: the distance from its centre to the nearest texel centre of the other kind, less half a texel. */
function slowByte(solids: readonly Rect[], field: Field, i: number, j: number): number {
  const radius = REACH * TEXELS;
  const x = field.left + (i + 0.5) / TEXELS;
  const y = field.bottom + (j + 0.5) / TEXELS;
  const here = inside(solids, x, y);
  let nearest = radius + 0.5;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (inside(solids, x + dx / TEXELS, y + dy / TEXELS) !== here) nearest = Math.min(nearest, Math.hypot(dx, dy) - 0.5);
    }
  }
  const tiles = Math.min(REACH, nearest / TEXELS) * (here ? -1 : 1);
  return Math.round((tiles / REACH) * 127.5 + 127.5);
}

const row = (field: Field, y: number): Uint8Array => {
  const j = (y - field.bottom) * TEXELS;
  return field.data.subarray(j * field.width, (j + 1) * field.width);
};

const drawn = (mesh: Mesh) => new Box3().setFromObject(mesh);
const fieldOf = (mesh: Mesh) => (mesh.material as ShaderMaterial).uniforms.field?.value as DataTexture;

describe('bakeField', () => {
  it('holds the distance to the nearest solid edge at every texel of a stretch of the tower', () => {
    const field = bakeField(tower.solids, -2, 100, (COLUMN_WIDTH + 4) * TEXELS, 40 * TEXELS);
    const wrong = [];
    for (let j = 0; j < field.height; j++) {
      for (let i = 0; i < field.width; i++) {
        if (field.data[j * field.width + i] !== slowByte(tower.solids, field, i, j)) wrong.push([i, j]);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('gives a texel the same value in any window that holds it', () => {
    const whole = bakeField(tower.solids, -2, 100, (COLUMN_WIDTH + 4) * TEXELS, 40 * TEXELS);
    const part = bakeField(tower.solids, 3, 110.25, 20, 30);
    for (let j = 0; j < part.height; j++) {
      const y = part.bottom + j / TEXELS;
      expect(row(part, y)).toEqual(row(whole, y).subarray((3 + 2) * TEXELS, (3 + 2) * TEXELS + 20));
    }
  });
});

describe('terrainStrips', () => {
  it('keeps a level that fits one texture as one strip', () => {
    const [strip, ...rest] = terrainStrips(tower.solids, tower.height, columnDrawHeight(tower.height));
    expect(rest).toEqual([]);
    expect(strip).toMatchObject({ bottom: 0, top: columnDrawHeight(tower.height) });
    expect(strip?.field).toMatchObject({ left: -2, bottom: -2, width: 88, height: (tower.height + 4) * TEXELS });
  });

  describe('on a 750-tile level', () => {
    const columnHeight = columnDrawHeight(tall.height);
    const strips = terrainStrips(tall.solids, tall.height, columnHeight);
    const whole = bakeField(tall.solids, -2, -2, (COLUMN_WIDTH + 4) * TEXELS, (tall.height + 4) * TEXELS);

    it('is 750 tiles tall and needs more than one strip', () => {
      expect(tall.height).toBe(750);
      expect(strips.length).toBeGreaterThan(1);
    });

    it('fits every strip in a 2048-texel texture', () => {
      for (const { field } of strips) {
        expect(field.height).toBeLessThanOrEqual(2048);
        expect(field.width).toBeLessThanOrEqual(2048);
      }
    });

    it('draws abutting runs from the floor to the top of the column', () => {
      expect(strips[0]?.bottom).toBe(0);
      expect(strips.at(-1)?.top).toBe(columnHeight);
      for (const [k, strip] of strips.entries()) {
        expect(strip.top).toBeGreaterThan(strip.bottom);
        if (k > 0) expect(strip.bottom).toBe(strips[k - 1]?.top);
      }
    });

    it('holds every texel the shader can tap from the run a strip draws', () => {
      for (const { bottom, top, field } of strips) {
        expect(field.left).toBeLessThanOrEqual(-TAP);
        expect(field.left + field.width / TEXELS).toBeGreaterThanOrEqual(COLUMN_WIDTH + TAP);
        expect(field.bottom).toBeLessThanOrEqual(bottom - TAP);
        expect(field.bottom + field.height / TEXELS).toBeGreaterThanOrEqual(Math.min(top, tall.height) + TAP);
      }
    });

    it('matches a single field of the whole level on every row', () => {
      let rows = 0;
      for (const { field } of strips) {
        for (let j = 0; j < field.height; j++, rows++) {
          const y = field.bottom + j / TEXELS;
          expect(row(field, y)).toEqual(row(whole, y));
        }
      }
      expect(rows).toBeGreaterThan(whole.height);
    });

    it('covers every solid: each solid tile reads as inside in the strip that draws it', () => {
      let tiles = 0;
      for (const solid of tall.solids) {
        for (let y = solid.bottom; y < solid.top; y++) {
          const strip = strips.find((s) => y >= s.bottom && y < s.top);
          if (!strip) throw new Error(`no strip draws height ${y}`);
          const centre = row(strip.field, y + 0.5);
          for (let x = solid.left; x < solid.right; x++, tiles++) {
            expect(centre[(x + 0.5 - strip.field.left) * TEXELS]).toBeLessThan(127);
          }
        }
      }
      expect(tiles).toBeGreaterThan(1000);
    });
  });
});

describe('createTerrain', () => {
  it('makes one named mesh per strip, drawing the whole column between them', () => {
    const columnHeight = columnDrawHeight(tall.height);
    const meshes = createTerrain(tall.solids, [], tall.height, columnHeight, sharedUniforms(towerBands(tall.height)), QUALITY.high).strips;
    expect(new Set(meshes.map((m) => m.name)).size).toBe(meshes.length);
    expect(meshes.every((m) => m.name !== '' && m.frustumCulled)).toBe(true);
    let top = 0;
    for (const mesh of meshes) {
      const box = drawn(mesh);
      expect([box.min.x, box.max.x, box.min.y]).toEqual([0, COLUMN_WIDTH, top]);
      top = box.max.y;
    }
    expect(top).toBe(columnHeight);
  });

  it('takes a level of MAX_LEVEL_TILES in textures of at most 2048 texels', () => {
    for (const { field } of terrainStrips([], MAX_LEVEL_TILES, columnDrawHeight(MAX_LEVEL_TILES))) {
      expect(field.height).toBeLessThanOrEqual(2048);
    }
  });
});

describe('terrain pieces', () => {
  const build = (solids: readonly Rect[], pieces: readonly Rect[], level = tower) =>
    createTerrain(solids, pieces, level.height, columnDrawHeight(level.height), sharedUniforms(towerBands(level.height)), QUALITY.high);
  const bytes = (meshes: readonly Mesh[]) => meshes.map((mesh) => Array.from(fieldOf(mesh).image.data ?? []));
  const without = (solids: readonly Rect[], ...gone: Rect[]) => solids.filter((s) => !gone.includes(s));
  const at = (left: number, bottom: number) => tower.solids.find((s) => s.left === left && s.bottom === bottom && s.top === bottom + 1);

  it.each([
    ['joined to the left wall', at(0, 104)],
    ['free', at(9, 59)],
  ])('draws a seated %s ledge from the same field as a baked one, and a loose one from the field of a level without it', (_, rect) => {
    if (!rect) throw new Error('no such ledge in the tower');
    const terrain = build(without(tower.solids, rect), [rect]);
    const [piece] = terrain.pieces;
    expect(bytes(terrain.strips)).toEqual(bytes(build(tower.solids, []).strips));
    piece?.seat(false);
    expect(bytes(terrain.strips)).toEqual(bytes(build(without(tower.solids, rect), []).strips));
    piece?.seat(true);
    expect(bytes(terrain.strips)).toEqual(bytes(build(tower.solids, []).strips));
  });

  it('keeps a seated neighbour while the piece beside it goes, across a seam between strips', () => {
    const seam = terrainStrips(tall.solids, tall.height, columnDrawHeight(tall.height))[1]?.bottom ?? 0;
    const a = { left: 4, right: 8, bottom: seam - 1, top: seam };
    const b = { left: 8, right: 11, bottom: seam - 1, top: seam + 1 };
    const solids = tall.solids.filter((s) => s.right <= 2 || s.left >= 13 || s.top < seam - 4 || s.bottom > seam + 4);
    const terrain = build(solids, [a, b], tall);
    terrain.pieces[0]?.seat(false);
    expect(bytes(terrain.strips)).toEqual(bytes(build([...solids, b], [], tall).strips));
  });

  it('shows the loose mesh only while the piece is out, drawn from a field of the piece alone', () => {
    const rect = { left: 0, right: 4, bottom: 100, top: 101 };
    const [piece] = build(tower.solids, [rect]).pieces;
    if (!piece) throw new Error('no piece');
    expect(piece.mesh.visible).toBe(false);
    piece.seat(false);
    expect(piece.mesh.visible).toBe(true);
    const box = drawn(piece.mesh);
    expect([box.min.x, box.max.x, box.min.y, box.max.y]).toEqual([-0.5, 4.5, 99.5, 101.5]);
    const { width, height, data } = fieldOf(piece.mesh).image;
    expect(data?.[(height / 2) * width + width / 2 - 2 * TEXELS]).toBeLessThan(127);
    expect(data?.[(height / 2) * width]).toBe(255);
  });

  it('frees the loose mesh and its field texture on dispose', () => {
    const [piece] = build(tower.solids, [{ left: 7, right: 10, bottom: 100, top: 101 }]).pieces;
    if (!piece) throw new Error('no piece');
    const texture = fieldOf(piece.mesh);
    let freed = 0;
    texture.addEventListener('dispose', () => freed++);
    piece.mesh.geometry.addEventListener('dispose', () => freed++);
    piece.dispose();
    expect(freed).toBe(2);
  });
});
