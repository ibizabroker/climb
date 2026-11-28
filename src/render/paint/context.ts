import { Vector3, type Texture } from 'three';
import type { Quality } from '../quality';
import { createNoiseTexture } from './noise';

/** Uniform objects every painted material shares, so one write per frame reaches all of them. */
export interface PaintUniforms {
  readonly uNoise: { value: Texture };
  /** Seconds since load, for drifting mist and particles. */
  readonly uTime: { value: number };
  /** Height in tiles of the view's centre. */
  readonly uCameraY: { value: number };
  /** Umbo's light: x and y in tiles, z its strength. */
  readonly uLight: { value: Vector3 };
}

export interface PaintContext {
  readonly quality: Quality;
  readonly uniforms: PaintUniforms;
  /** The tower's drawn height in tiles. */
  readonly columnHeight: number;
  /** Shader defines every painted material needs. */
  readonly defines: { readonly OCTAVES: number };
}

export function createPaintContext(quality: Quality, columnHeight: number): PaintContext {
  return {
    quality,
    columnHeight,
    uniforms: {
      uNoise: { value: createNoiseTexture() },
      uTime: { value: 0 },
      uCameraY: { value: 0 },
      uLight: { value: new Vector3(0, 0, 0) },
    },
    defines: { OCTAVES: quality.octaves },
  };
}
