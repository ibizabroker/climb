export type Quality = 'high' | 'low';

export interface QualityProfile {
  readonly name: Quality;
  /** Bloom target size as a fraction of the column's device pixels. */
  readonly bloomScale: number;
  /** Blur passes, each one horizontal and one vertical. */
  readonly bloomPasses: number;
  readonly sparks: number;
  readonly motes: number;
  readonly fogBands: boolean;
}

const PROFILES: Readonly<Record<Quality, QualityProfile>> = {
  high: { name: 'high', bloomScale: 0.5, bloomPasses: 3, sparks: 160, motes: 360, fogBands: true },
  low: { name: 'low', bloomScale: 0.25, bloomPasses: 1, sparks: 60, motes: 120, fogBands: false },
};

/** The profile a `?quality=` value names, high for a missing or unknown one. */
export function qualityNamed(name: string | null): QualityProfile {
  return name === 'low' ? PROFILES.low : PROFILES.high;
}
