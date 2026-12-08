import { DEFAULT_TUNING, inTuningRange, type Tuning } from '../sim/tuning';

export const TUNING_STORAGE_KEY = 'climb.tuning.v1';

type TuningKey = keyof Tuning;

const TUNING_KEYS = /* @__PURE__ */ Object.keys(DEFAULT_TUNING) as TuningKey[];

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
