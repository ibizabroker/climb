import { CanvasTexture, type Texture } from 'three';
import { UMBO } from '../art/umbo/spec';
import type { PartId } from '../rig/transforms';

export type UmboPalette = Readonly<Record<keyof typeof UMBO.palettes.violet, string>>;
type PaletteName = keyof typeof UMBO.palettes;

/** The palette a `?palette=` value names, or the one the parts are drawn in for a missing or unknown name. */
export function paletteNamed(name: string | null): UmboPalette {
  const known = name !== null && Object.hasOwn(UMBO.palettes, name);
  return UMBO.palettes[known ? (name as PaletteName) : UMBO.drawnPalette];
}

/** Texels per art unit. Umbo is drawn at 0.5 to 1.7 device pixels per unit, so mipmaps only ever shrink it. */
export const ATLAS_PX_PER_UNIT = 2;
export const ATLAS_SIZE = 512;
const GAP_PX = 4;

export interface AtlasCell {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type AtlasLayout = Readonly<Record<PartId, AtlasCell>>;

/** Shelf-packs every part's bounds into the square atlas, tallest first. */
export function packAtlas(): AtlasLayout {
  const sized = UMBO.parts
    .map(({ id, bounds }) => ({
      id,
      width: (bounds[2] - bounds[0]) * ATLAS_PX_PER_UNIT,
      height: (bounds[3] - bounds[1]) * ATLAS_PX_PER_UNIT,
    }))
    .sort((a, b) => b.height - a.height);
  const cells: Partial<Record<PartId, AtlasCell>> = {};
  let x = GAP_PX;
  let y = GAP_PX;
  let shelf = 0;
  for (const { id, width, height } of sized) {
    if (x + width + GAP_PX > ATLAS_SIZE) {
      x = GAP_PX;
      y += shelf + GAP_PX;
      shelf = 0;
    }
    if (y + height + GAP_PX > ATLAS_SIZE) throw new Error(`Umbo part ${id} does not fit the atlas`);
    cells[id] = { x, y, width, height };
    x += width + GAP_PX;
    shelf = Math.max(shelf, height);
  }
  return cells as AtlasLayout;
}

export function recolour(svg: string, palette: UmboPalette): string {
  const drawn: UmboPalette = UMBO.palettes[UMBO.drawnPalette];
  const swaps = new Map<string, string>();
  for (const key of Object.keys(drawn) as (keyof UmboPalette)[]) {
    if (key !== 'name') swaps.set(drawn[key].toLowerCase(), palette[key]);
  }
  return svg.replace(/#[0-9a-f]{6}\b/gi, (colour) => swaps.get(colour.toLowerCase()) ?? colour);
}

/** One SVG document with every part drawn in its cell, in the given palette. */
export function atlasSvg(
  drawings: Readonly<Record<PartId, string>>,
  layout: AtlasLayout,
  palette: UmboPalette,
): string {
  const cells = UMBO.parts.map(({ id, bounds }) => {
    const inner = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(drawings[id])?.[1];
    if (inner === undefined) throw new Error(`Umbo part ${id} is not an SVG document`);
    const { x, y, width, height } = layout[id];
    const viewBox = `${bounds[0]} ${bounds[1]} ${bounds[2] - bounds[0]} ${bounds[3] - bounds[1]}`;
    return `<svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="${viewBox}">${inner}</svg>`;
  });
  const size = `width="${ATLAS_SIZE}" height="${ATLAS_SIZE}"`;
  return recolour(`<svg xmlns="http://www.w3.org/2000/svg" ${size}>${cells.join('')}</svg>`, palette);
}

/** Rasterises the atlas once. The texture holds premultiplied sRGB, ready to composite as drawn. */
export async function rasteriseAtlas(svg: string): Promise<Texture> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no 2D canvas to rasterise Umbo');
  context.drawImage(image, 0, 0, ATLAS_SIZE, ATLAS_SIZE);
  const texture = new CanvasTexture(canvas);
  texture.premultiplyAlpha = true;
  return texture;
}
