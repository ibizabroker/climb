import {
  DEFAULT_TOUCH_SETTINGS,
  TOUCH_OPACITY_RANGE,
  TOUCH_SCALE_RANGE,
  type TouchSettings,
} from '../input/touch';
import { DEFAULT_TUNING, inTuningRange, type Tuning } from '../sim/tuning';

export const TUNING_STORAGE_KEY = 'climb.tuning.v1';

type TuningKey = keyof Tuning;

const TUNING_KEYS = Object.keys(DEFAULT_TUNING) as TuningKey[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseStoredTuning(raw: string | null): Tuning {
  if (raw === null) return DEFAULT_TUNING;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return DEFAULT_TUNING;
  }
  if (!isRecord(parsed)) return DEFAULT_TUNING;
  const tuning: { -readonly [K in TuningKey]: number } = { ...DEFAULT_TUNING };
  for (const key of TUNING_KEYS) {
    const value = parsed[key];
    if (inTuningRange(key, value)) tuning[key] = value;
  }
  return tuning;
}

export function loadTuning(): Tuning {
  try {
    return parseStoredTuning(localStorage.getItem(TUNING_STORAGE_KEY));
  } catch {
    return DEFAULT_TUNING;
  }
}

export function saveTuning(tuning: Tuning): void {
  try {
    localStorage.setItem(TUNING_STORAGE_KEY, JSON.stringify(tuning));
  } catch {
    // Storage is blocked or full, and the session still works without persistence.
  }
}

export const TOUCH_STORAGE_KEY = 'climb.touch.v1';

function inRange(value: unknown, range: { min: number; max: number }, fallback: number): number {
  return typeof value === 'number' && value >= range.min && value <= range.max ? value : fallback;
}

export function parseStoredTouch(raw: string | null): TouchSettings {
  if (raw === null) return DEFAULT_TOUCH_SETTINGS;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return DEFAULT_TOUCH_SETTINGS;
  }
  if (!isRecord(parsed)) return DEFAULT_TOUCH_SETTINGS;
  return {
    scale: inRange(parsed.scale, TOUCH_SCALE_RANGE, DEFAULT_TOUCH_SETTINGS.scale),
    opacity: inRange(parsed.opacity, TOUCH_OPACITY_RANGE, DEFAULT_TOUCH_SETTINGS.opacity),
  };
}

export function loadTouch(): TouchSettings {
  try {
    return parseStoredTouch(localStorage.getItem(TOUCH_STORAGE_KEY));
  } catch {
    return DEFAULT_TOUCH_SETTINGS;
  }
}

export function saveTouch(settings: TouchSettings): void {
  try {
    localStorage.setItem(TOUCH_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage is blocked or full, and the session still works without persistence.
  }
}
