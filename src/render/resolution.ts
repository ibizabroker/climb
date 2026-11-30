/** Each step down draws about 30 percent fewer pixels than the one above. */
export const RESOLUTION_SCALES = [1, 0.85, 0.72, 0.6, 0.5] as const;

/** A frame gap above this missed 60 fps: a missed vsync at 60 Hz reads about 33 ms, and on-time gaps jitter up to about 22 ms. */
export const SLOW_FRAME_MS = 25;
/**
 * A gap this many times the display's own interval missed a vsync. A browser that caps frames at 30 Hz (iOS Low Power
 * Mode, Chrome Energy Saver) delivers 33 ms gaps that no resolution can shorten, so they count as on time.
 */
const LATE_FACTOR = 1.25;
/** The interval is the lowest of these windows' 10th-percentile gaps, so a run of slow windows does not pass for the display's rate. */
const CADENCE_WINDOWS = 10;
/** No browser caps frames below 30 Hz, so a window whose fast frames run longer than this measured load, not the display. */
const SLOWEST_CADENCE_MS = 1000 / 30 + 1;
const DEFAULT_CADENCE_MS = 1000 / 60;
/** A gap this long is a hidden tab or a stall, not load. */
const STALL_MS = 250;
/** Shader compiles and texture uploads at boot run slow frames that say nothing about load. */
const WARMUP_MS = 2000;
/** A resize reallocates the drawing buffer, so the frames just after a change are not judged. */
const SETTLE_MS = 250;
const WINDOW_MS = 1000;
const STEP_DOWN_SHARE = 0.1;
const HEADROOM_SHARE = 0.02;
const HOLD_MS = 3000;
const MAX_HOLD_MS = 24_000;
const REVERT_MS = 2500;
/**
 * A step down gained when its first window's mean gap, which tracks frame rate, fell by a tenth. One that did not means
 * fewer pixels cannot help, as under CPU load or vsyncs missed for other reasons, so the scale returns to where the
 * steps began and holds there while the overload stays no worse, for a back-off that doubles each time. A window far
 * slower than the one before the step saw the load grow, which says nothing about the step.
 */
const GAIN_GAP = 0.9;
const WORSE_GAP = 1.25;
const BACKOFF_MS = 8000;
const MAX_BACKOFF_MS = 120_000;

export interface ResolutionController {
  scaleFor: (gapMs: number) => number;
}

/**
 * `minScale` is the lowest scale worth drawing at, which replaces any lower step of the ladder. Separate step-down and
 * headroom thresholds, and a hold that doubles after each step up that falls back, keep it from pumping between levels.
 * A step down that gains nothing is undone, so load that pixels cannot fix keeps full scale.
 */
export function createResolutionController(minScale = 0): ResolutionController {
  const floor = Math.min(1, Math.max(minScale, RESOLUTION_SCALES.at(-1) ?? 1));
  const ladder = [...RESOLUTION_SCALES.filter((scale) => scale > floor), floor];
  let level = 0;
  let quietMs = WARMUP_MS;
  let windowMs = 0;
  let gaps: number[] = [];
  const cadences: number[] = [];
  let headroomMs = 0;
  let holdMs = HOLD_MS;
  let probationMs: number | null = null;
  let clockMs = 0;
  /**
   * The level a run of steps down began at, and the mean gap that led to the latest step until the first window after
   * it judges whether it gained. The run ends once headroom holds, so a step that gained by luck is undone with the rest.
   */
  let descent: { fromLevel: number; steppedAtGapMs: number | null } | null = null;
  let futile: { level: number; gapMs: number; untilMs: number } | null = null;
  let backoffMs = BACKOFF_MS;

  const scale = (): number => ladder[level] ?? 1;
  const restartWindow = (): void => {
    windowMs = 0;
    gaps = [];
  };
  const change = (to: number): void => {
    level = to;
    headroomMs = 0;
    quietMs = SETTLE_MS;
    restartWindow();
  };

  function judgeWindow(): void {
    const sorted = gaps.sort((a, b) => a - b);
    restartWindow();
    const fastMs = sorted[Math.floor(sorted.length / 10)] ?? 0;
    if (fastMs <= SLOWEST_CADENCE_MS && cadences.push(fastMs) > CADENCE_WINDOWS) cadences.shift();
    const cadenceMs = cadences.length > 0 ? Math.min(...cadences) : DEFAULT_CADENCE_MS;
    const slowMs = Math.max(SLOW_FRAME_MS, cadenceMs * LATE_FACTOR);
    const share = sorted.filter((gap) => gap > slowMs).length / sorted.length;
    const meanGapMs = sorted.reduce((sum, gap) => sum + gap, 0) / sorted.length;
    const steppedAtGapMs = descent?.steppedAtGapMs ?? null;
    if (descent) descent.steppedAtGapMs = null;
    const gainedNothing = steppedAtGapMs !== null && meanGapMs > steppedAtGapMs * GAIN_GAP && meanGapMs < steppedAtGapMs * WORSE_GAP;
    if (descent && gainedNothing) {
      futile = { level: descent.fromLevel, gapMs: steppedAtGapMs, untilMs: clockMs + backoffMs };
      backoffMs = Math.min(backoffMs * 2, MAX_BACKOFF_MS);
      change(descent.fromLevel);
      descent = null;
      return;
    }
    if (share > STEP_DOWN_SHARE) {
      if (futile?.level === level && clockMs < futile.untilMs && meanGapMs < futile.gapMs * WORSE_GAP) {
        headroomMs = 0;
        return;
      }
      if (probationMs !== null) holdMs = Math.min(holdMs * 2, MAX_HOLD_MS);
      probationMs = null;
      if (level < ladder.length - 1) {
        descent ??= { fromLevel: level, steppedAtGapMs: null };
        descent.steppedAtGapMs = meanGapMs;
        change(level + 1);
      } else headroomMs = 0;
      return;
    }
    if (probationMs !== null && probationMs >= REVERT_MS) {
      probationMs = null;
      holdMs = HOLD_MS;
    }
    headroomMs = share <= HEADROOM_SHARE ? headroomMs + WINDOW_MS : 0;
    if (headroomMs >= HOLD_MS) {
      descent = null;
      futile = null;
      backoffMs = BACKOFF_MS;
    }
    if (headroomMs >= holdMs && level > 0) {
      change(level - 1);
      probationMs = 0;
    }
  }

  return {
    scaleFor(gapMs) {
      clockMs += gapMs;
      if (gapMs > STALL_MS) {
        restartWindow();
        return scale();
      }
      if (probationMs !== null) probationMs += gapMs;
      if (quietMs > 0) {
        quietMs -= gapMs;
        return scale();
      }
      windowMs += gapMs;
      gaps.push(gapMs);
      if (windowMs >= WINDOW_MS) judgeWindow();
      return scale();
    },
  };
}
