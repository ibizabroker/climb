export type Quality = 'low' | 'high';

export interface QualityProfile {
  readonly quality: Quality;
  /** Side of the square bloom target around Umbo, in texels. */
  readonly bloomPx: number;
  /** Horizontal and vertical blur pass pairs over the bloom target. */
  readonly bloomBlurs: number;
  readonly motesBack: number;
  readonly motesFront: number;
  /** Spores in the pool that Umbo's landings and kicks puff. */
  readonly puffs: number;
  /** Spore moths and peepers along the whole climb. */
  readonly moths: number;
  readonly peepers: number;
  /** Depths of the drifting mist sheets, far to near. */
  readonly mistDepths: readonly number[];
  readonly godRays: boolean;
  /** Fine terrain detail: grass blades, hanging roots, a second noise octave. */
  readonly terrainDetail: boolean;
  /** Resolution of the scenery behind the column, as a fraction of the canvas's, before the stage's own cap of one pixel per CSS pixel. Below 1 it renders to a smaller target, scaled up. */
  readonly sceneryScale: number;
  /** The highest canvas pixels per CSS pixel. Above it the browser upscales the canvas. */
  readonly maxPixelRatio: number;
  /** Which near stalk atlases load: full size, or half size at a quarter of the texture memory. */
  readonly stalkAtlas: 'full' | 'half';
}

export const QUALITY: Readonly<Record<Quality, QualityProfile>> = {
  high: {
    quality: 'high',
    bloomPx: 192,
    bloomBlurs: 2,
    motesBack: 260,
    motesFront: 90,
    puffs: 96,
    moths: 14,
    peepers: 18,
    mistDepths: [-70, -38, -14],
    godRays: true,
    terrainDetail: true,
    sceneryScale: 1,
    maxPixelRatio: 2,
    stalkAtlas: 'full',
  },
  low: {
    quality: 'low',
    bloomPx: 48,
    bloomBlurs: 1,
    motesBack: 60,
    motesFront: 24,
    puffs: 48,
    moths: 8,
    peepers: 10,
    mistDepths: [-38],
    godRays: false,
    terrainDetail: false,
    sceneryScale: 0.5,
    maxPixelRatio: 1.5,
    stalkAtlas: 'half',
  },
};

const isQuality = (name: string | null): name is Quality => name === 'low' || name === 'high';

/** What the page can tell about the device before it renders anything. */
export interface DeviceSignals {
  readonly coarsePointer: boolean;
  /** The screen's shorter side, in CSS pixels. */
  readonly shortSide: number;
  readonly pixelRatio: number;
  /** Logical cores, when the browser says. */
  readonly cores?: number;
  /** Device memory in GB, when the browser says (Chromium only, 0.25 to 8). */
  readonly memoryGb?: number;
}

/** Phones, small dense screens, and devices short on cores or memory start on low. */
export function deviceQuality({ coarsePointer, shortSide, pixelRatio, cores, memoryGb }: DeviceSignals): Quality {
  const phone = coarsePointer && shortSide < 600;
  const denseSmall = pixelRatio > 2 && shortSide < 900;
  const weak = (cores !== undefined && cores <= 4) || (memoryGb !== undefined && memoryGb <= 4);
  return phone || denseSmall || weak ? 'low' : 'high';
}

/** What chose the tier. `stored` is an old `climb.quality` value saved before it recorded its origin. */
export type QualitySource = 'query' | 'menu' | 'device' | 'probe' | 'stored';

export interface QualityChoice {
  readonly quality: Quality;
  readonly source: QualitySource;
}

/** `climb.quality` holds `high` (old) or `high:device` / `low:probe`. */
function parseRemembered(raw: string | null): QualityChoice | null {
  const [tier = null, origin] = raw?.split(':') ?? [];
  if (!isQuality(tier)) return null;
  return { quality: tier, source: origin === 'device' || origin === 'probe' ? origin : 'stored' };
}

/** `?quality=` wins, then the menu's explicit tier, then the remembered one, then the device's own tier. */
export function chooseQuality(
  query: string | null,
  menu: string | null,
  remembered: string | null,
  device: DeviceSignals,
): QualityChoice {
  if (isQuality(query)) return { quality: query, source: 'query' };
  if (isQuality(menu)) return { quality: menu, source: 'menu' };
  return parseRemembered(remembered) ?? { quality: deviceQuality(device), source: 'device' };
}

/** A median frame gap above this, after warm-up on high, means the device cannot hold about 40 fps. */
export const PROBE_SLOW_MS = 25;
/** Frames skipped while shaders compile and textures upload, then frames measured. */
export const PROBE_WARMUP_FRAMES = 60;
export const PROBE_FRAMES = 90;

/** The tier a first launch on high should remember, from its warm-up frame gaps in ms. */
export function probedQuality(frameGaps: readonly number[]): Quality {
  const sorted = [...frameGaps].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  return median > PROBE_SLOW_MS ? 'low' : 'high';
}

export const QUALITY_STORAGE_KEY = 'climb.quality';

export function readDevice(): DeviceSignals {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    coarsePointer: window.matchMedia('(pointer: coarse)').matches,
    shortSide: Math.min(screen.width, screen.height),
    pixelRatio: window.devicePixelRatio,
    cores: nav.hardwareConcurrency || undefined,
    memoryGb: nav.deviceMemory,
  };
}

export function loadQuality(): string | null {
  try {
    return localStorage.getItem(QUALITY_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveQuality(quality: Quality, source: 'device' | 'probe'): void {
  try {
    localStorage.setItem(QUALITY_STORAGE_KEY, `${quality}:${source}`);
  } catch {
    // Storage is blocked, so the next launch picks again.
  }
}
