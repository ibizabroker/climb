import { Vector3, type IUniform } from 'three';

/** Uniforms every lit material shares, written once per frame. */
export interface Glow {
  /** Seconds since load. */
  readonly time: IUniform<number>;
  /** Umbo's core in tiles, where its light comes from. */
  readonly umbo: IUniform<Vector3>;
  /** Height in tiles of the view's centre. */
  readonly cameraY: IUniform<number>;
  /** 1 while the bloom pass draws, so materials output only what glows. */
  readonly bloomPass: IUniform<number>;
  /** Half the drawing buffer's height in pixels, to size points in tiles. */
  readonly pointScale: IUniform<number>;
}

export function createGlow(): Glow {
  return {
    time: { value: 0 },
    umbo: { value: new Vector3() },
    cameraY: { value: 0 },
    bloomPass: { value: 0 },
    pointScale: { value: 1 },
  };
}

/** Objects on this layer draw into the bloom target. */
export const BLOOM_LAYER = 1;
