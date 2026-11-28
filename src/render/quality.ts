export type Quality = 'low' | 'high';

export interface QualityProfile {
  readonly quality: Quality;
  /** Side of the square bloom target around Umbo, in texels. */
  readonly bloomPx: number;
  /** Horizontal and vertical blur pass pairs over the bloom target. */
  readonly bloomBlurs: number;
  readonly motesBack: number;
  readonly motesFront: number;
  /** Depths of the drifting mist sheets, far to near. */
  readonly mistDepths: readonly number[];
  readonly godRays: boolean;
  /** Fine terrain detail: grass blades, hanging roots, a second noise octave. */
  readonly terrainDetail: boolean;
  /** Fern fronds at each branch end of the near forest layers. */
  readonly frondsPerBranch: number;
}

export const QUALITY: Readonly<Record<Quality, QualityProfile>> = {
  high: {
    quality: 'high',
    bloomPx: 192,
    bloomBlurs: 2,
    motesBack: 260,
    motesFront: 90,
    mistDepths: [-70, -38, -14],
    godRays: true,
    terrainDetail: true,
    frondsPerBranch: 3,
  },
  low: {
    quality: 'low',
    bloomPx: 48,
    bloomBlurs: 1,
    motesBack: 60,
    motesFront: 24,
    mistDepths: [-38],
    godRays: false,
    terrainDetail: false,
    frondsPerBranch: 2,
  },
};

/** The profile a `?quality=` value names: `low`, or `high` for anything else. */
export function qualityNamed(name: string | null): QualityProfile {
  return name === 'low' ? QUALITY.low : QUALITY.high;
}
