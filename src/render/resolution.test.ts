import { describe, expect, it } from 'vitest';
import { createResolutionController, RESOLUTION_SCALES, SLOW_FRAME_MS } from './resolution';

const AT_60 = 1000 / 60;
const MISSED = 2000 / 60;

interface Frame {
  readonly at: number;
  readonly gap: number;
  readonly scale: number;
}

function run(seconds: number, gapAt: (scale: number, at: number) => number, controller = createResolutionController()): Frame[] {
  const frames: Frame[] = [];
  let scale = 1;
  for (let at = 0; at < seconds * 1000; ) {
    const gap = gapAt(scale, at);
    at += gap;
    scale = controller.scaleFor(gap);
    frames.push({ at, gap, scale });
  }
  return frames;
}

/**
 * A GPU that runs at most one frame ahead of the display, as browsers do: each frame shows on the first vsync after it
 * finishes, so a 20 ms frame at 60 Hz mixes 17 and 33 ms gaps.
 */
function display(vsyncMs: number, costAt: (scale: number) => number): (scale: number) => number {
  let done = 0;
  let shown = 0;
  return (scale) => {
    done = Math.max(done, shown - vsyncMs) + costAt(scale);
    const previous = shown;
    shown = Math.ceil(done / vsyncMs - 1e-9) * vsyncMs;
    return shown - previous;
  };
}

/** Draw cost proportional to pixels, like a fill-bound GPU, after `idleMs` of 60 fps. */
function fillBound(fullMs: number, idleMs = 4000): (scale: number, at: number) => number {
  const frame = display(AT_60, (scale) => fullMs * scale * scale);
  return (scale, at) => (at < idleMs ? AT_60 : frame(scale));
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

const belowFull = (frames: readonly Frame[]): number =>
  frames.filter((frame) => frame.scale < 1).reduce((sum, frame) => sum + frame.gap, 0) / (frames.at(-1)?.at ?? 1);
const lowest = (frames: readonly Frame[]): number => Math.min(...frames.map((frame) => frame.scale));

const changes = (frames: readonly Frame[]): Frame[] => frames.filter((frame, i) => i > 0 && frame.scale !== frames[i - 1]?.scale);
const lastScale = (frames: readonly Frame[]): number | undefined => frames.at(-1)?.scale;

describe('createResolutionController', () => {
  it('keeps full resolution at a steady 60 or 120 fps', () => {
    expect(changes(run(60, () => AT_60))).toEqual([]);
    expect(changes(run(60, () => 1000 / 120))).toEqual([]);
  });

  it('ignores the slow boot frames, a hitch a second, and a hidden tab', () => {
    expect(changes(run(30, (_, at) => (at < 1500 ? 60 : AT_60)))).toEqual([]);
    expect(changes(run(30, (_, at) => (Math.floor(at / 1000) !== Math.floor((at + AT_60) / 1000) ? 90 : AT_60)))).toEqual([]);
    expect(changes(run(30, (_, at) => (at > 2050 && at < 2080 ? 10_000 : AT_60)))).toEqual([]);
  });

  it('holds full resolution for 5 minutes where the browser caps frames at 30 Hz', () => {
    expect(changes(run(300, () => MISSED))).toEqual([]);
  });

  it('holds full resolution on a display at 33 Hz, or at 40 Hz with half a millisecond of jitter', () => {
    expect(changes(run(120, () => 30))).toEqual([]);
    const jitter = seeded(7);
    expect(changes(run(120, () => 25 + jitter() - 0.5))).toEqual([]);
  });

  it('returns to full resolution and backs off when stepping down gains nothing, as with 12 percent of vsyncs missed', () => {
    for (const seed of [1, 2, 3, 6, 13]) {
      const missed = seeded(seed);
      const frames = run(300, () => (missed() < 0.12 ? MISSED : AT_60));
      expect(lowest(frames)).toBeGreaterThanOrEqual(RESOLUTION_SCALES[2]);
      expect(belowFull(frames)).toBeLessThan(0.05);
      expect(lastScale(frames)).toBe(1);
      const probes = changes(frames).filter((step) => step.scale < 1 && step.at > 0);
      expect(probes.length).toBeLessThanOrEqual(12);
    }
  });

  it('returns to full resolution when a host stalls one frame in six at a 30 Hz cap', () => {
    const stall = seeded(9);
    const frames = run(300, () => (stall() < 0.16 ? 67 + 33 * stall() : MISSED));
    expect(lowest(frames)).toBeGreaterThanOrEqual(RESOLUTION_SCALES[2]);
    expect(belowFull(frames)).toBeLessThan(0.05);
    expect(lastScale(frames)).toBe(1);
  });

  it('holds full resolution under CPU load that pixels barely change, steady or erratic', () => {
    const steady = run(300, display(AT_60, (scale) => 24 + 2 * scale * scale));
    const erratic = seeded(5);
    const throttled = run(300, () => 60 + 60 * erratic());
    expect(belowFull(steady)).toBeLessThan(0.05);
    expect(belowFull(throttled)).toBeLessThan(0.1);
    for (const frames of [steady, throttled]) {
      expect(lowest(frames)).toBeGreaterThanOrEqual(RESOLUTION_SCALES[2]);
      expect(lastScale(frames)).toBe(1);
    }
  });

  it('still steps down within seconds when a fill-bound load arrives while it backs off', () => {
    const missed = seeded(4);
    const load = fillBound(40, 60_000);
    const frames = run(80, (scale, at) => (at < 60_000 ? (missed() < 0.12 ? MISSED : AT_60) : load(scale, at)));
    expect(frames.find((frame) => frame.at > 60_000 && frame.scale <= RESOLUTION_SCALES[2])?.at).toBeLessThan(68_000);
  });

  it('keeps the steps that gained when a later one gains nothing, as when frames snap to vsync', () => {
    const snapped = (scale: number, at: number): number => (at < 4000 ? AT_60 : Math.ceil((40 * scale * scale) / AT_60) * AT_60);
    const frames = run(60, snapped);
    expect(changes(frames).slice(0, 3).map((step) => step.scale)).toEqual([0.85, 0.72, 0.85]);
    expect(lowest(frames)).toBe(0.72);
    expect(lastScale(frames)).toBe(0.85);
  });

  it('steps down one level at a time, about a second apart, to the floor while every level runs slow', () => {
    const frames = run(20, fillBound(80));
    const steps = changes(frames);
    expect(steps.map((step) => step.scale)).toEqual(RESOLUTION_SCALES.slice(1));
    steps.slice(1).forEach((step, i) => expect(step.at - (steps[i]?.at ?? 0)).toBeGreaterThanOrEqual(1000));
    expect(lastScale(frames)).toBe(RESOLUTION_SCALES.at(-1));
  });

  it('steps down from the first frame when frames run slower than any browser cap', () => {
    expect(lastScale(run(20, fillBound(80, 0)))).toBeLessThan(1);
    expect(lastScale(run(20, display(AT_60, (scale) => 40 * scale * scale)))).toBeLessThan(1);
    expect(lastScale(run(20, display(AT_60, (scale) => 30 * scale * scale)))).toBeLessThan(1);
  });

  it('never steps below the floor it is given, and never moves when the floor is full scale', () => {
    const phone = run(30, fillBound(80), createResolutionController(1 / 1.5));
    expect(new Set(phone.map((frame) => frame.scale))).toEqual(new Set([1, 0.85, 0.72, 1 / 1.5]));
    expect(changes(run(30, fillBound(80), createResolutionController(1)))).toEqual([]);
  });

  it('climbs back to full resolution once the load is gone', () => {
    const controller = createResolutionController();
    expect(lastScale(run(10, fillBound(80), controller))).toBeLessThan(1);
    expect(lastScale(run(30, () => AT_60, controller))).toBe(1);
  });

  it('holds a lowered level while frames are marginal, neither slow enough to drop nor clear enough to climb', () => {
    const controller = createResolutionController();
    run(10, fillBound(80), controller);
    let frame = 0;
    const marginal = run(60, () => (++frame % 20 === 0 ? MISSED : AT_60), controller).filter((f) => f.at > 2000);
    expect(marginal[0]?.scale).toBeLessThan(1);
    expect(changes(marginal)).toEqual([]);
  });

  it('settles where frames fit and probes upward less and less often', () => {
    const fitsAt = RESOLUTION_SCALES[3];
    const frames = run(180, fillBound(40));
    const settled = frames.filter((frame) => frame.at > 10_000);
    const slowShare = settled.filter((frame) => frame.gap > SLOW_FRAME_MS).length / settled.length;
    expect(slowShare).toBeLessThan(0.05);
    const probes = changes(settled).filter((step) => step.scale > fitsAt);
    const intervals = probes.slice(1).map((probe, i) => probe.at - (probes[i]?.at ?? 0));
    intervals.slice(1).forEach((interval, i) => expect(interval).toBeGreaterThanOrEqual((intervals[i] ?? 0) - 100));
    expect(changes(frames.filter((frame) => frame.at > 120_000)).length).toBeLessThanOrEqual(6);
  });
});
