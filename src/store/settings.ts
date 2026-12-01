import {
  DEFAULT_TOUCH_SETTINGS,
  TOUCH_OPACITY_RANGE,
  TOUCH_SCALE_RANGE,
  type TouchSettings,
} from '../input/touch';
import { DEFAULT_BINDINGS, parseBindings, type Bindings } from '../input/bindings';
import type { Quality } from '../render/quality';

/** `auto` keeps the tier the device and its first-launch probe chose, remembered under `climb.quality`. */
export type QualitySetting = 'auto' | Quality;
export const QUALITY_SETTINGS: readonly QualitySetting[] = ['auto', 'low', 'high'];

export interface Settings {
  /** 0 to 1. */
  readonly music: number;
  /** 0 to 1. */
  readonly sfx: number;
  readonly quality: QualitySetting;
  readonly touch: TouchSettings;
  /** The keyboard's keys per action. Touch screens never show them. */
  readonly bindings: Bindings;
}

export const VOLUME_RANGE = { min: 0, max: 1 } as const;

export const DEFAULT_SETTINGS: Settings = {
  music: 0.7,
  sfx: 0.8,
  quality: 'auto',
  touch: DEFAULT_TOUCH_SETTINGS,
  bindings: DEFAULT_BINDINGS,
};

export const SETTINGS_STORAGE_KEY = 'climb.settings.v1';
/** Before settings, the debug panel stored the touch buttons here. */
export const LEGACY_TOUCH_STORAGE_KEY = 'climb.touch.v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(raw: string | null): Record<string, unknown> {
  if (raw === null) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function inRange(value: unknown, range: { min: number; max: number }, fallback: number): number {
  return typeof value === 'number' && value >= range.min && value <= range.max ? value : fallback;
}

function parseTouch(value: unknown): TouchSettings {
  const touch = isRecord(value) ? value : {};
  return {
    scale: inRange(touch.scale, TOUCH_SCALE_RANGE, DEFAULT_TOUCH_SETTINGS.scale),
    opacity: inRange(touch.opacity, TOUCH_OPACITY_RANGE, DEFAULT_TOUCH_SETTINGS.opacity),
  };
}

/** Each corrupt or missing field falls back on its own. With no stored settings, the touch buttons come from the legacy key. */
export function parseSettings(raw: string | null, legacyTouch: string | null): Settings {
  const stored = parseJson(raw);
  const quality = QUALITY_SETTINGS.find((q) => q === stored.quality);
  return {
    music: inRange(stored.music, VOLUME_RANGE, DEFAULT_SETTINGS.music),
    sfx: inRange(stored.sfx, VOLUME_RANGE, DEFAULT_SETTINGS.sfx),
    quality: quality ?? DEFAULT_SETTINGS.quality,
    touch: parseTouch(raw === null ? parseJson(legacyTouch) : stored.touch),
    bindings: parseBindings(stored.bindings),
  };
}

/** Returns whether the write landed. A blocked or full store loses only persistence, and the session still works. */
export function saveSettings(settings: Settings): boolean {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

/** Moves the legacy touch key into settings once, so a later load reads only `climb.settings.v1`. */
export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    const settings = parseSettings(raw, localStorage.getItem(LEGACY_TOUCH_STORAGE_KEY));
    if (raw === null && saveSettings(settings)) localStorage.removeItem(LEGACY_TOUCH_STORAGE_KEY);
    return settings;
  } catch {
    return DEFAULT_SETTINGS;
  }
}
