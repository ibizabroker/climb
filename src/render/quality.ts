export type QualityName = 'low' | 'high';

export interface Quality {
  readonly name: QualityName;
  /** Bloom buffer size as a fraction of the canvas, and how many blur rounds run on it. */
  readonly bloom: { readonly scale: number; readonly rounds: number };
  /** Drifting pollen and petals behind the column and in front of it. */
  readonly particles: { readonly back: number; readonly front: number };
  /** Translucent mist bands between the scenery layers. */
  readonly fogBands: number;
  /** Painted scenery layers, far to near. Low keeps the far and near ones. */
  readonly sceneryLayers: number;
  /** The scenery's render resolution as a fraction of the canvas. */
  readonly sceneryScale: number;
  /** Texels per tile the static scenery layers are painted at, for a layer at the column's depth. */
  readonly bakePxPerTile: number;
  /** Noise octaves in the painted shaders. */
  readonly octaves: number;
}

const QUALITIES: Readonly<Record<QualityName, Quality>> = {
  high: {
    name: 'high',
    bloom: { scale: 1 / 4, rounds: 2 },
    particles: { back: 180, front: 28 },
    fogBands: 4,
    sceneryLayers: 5,
    bakePxPerTile: 12,
    sceneryScale: 0.4,
    octaves: 3,
  },
  low: {
    name: 'low',
    bloom: { scale: 1 / 8, rounds: 1 },
    particles: { back: 48, front: 8 },
    fogBands: 1,
    sceneryLayers: 3,
    bakePxPerTile: 6,
    sceneryScale: 0.34,
    octaves: 1,
  },
};

/** The quality a `?quality=` value names, high for a missing or unknown one. */
export function qualityNamed(name: string | null): Quality {
  return name === 'low' ? QUALITIES.low : QUALITIES.high;
}
