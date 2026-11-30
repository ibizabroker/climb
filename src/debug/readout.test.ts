import { describe, expect, it } from 'vitest';
import type { PerfSamples } from './hook';
import { formatReadout } from './readout';

function samples(frameMs: number[], workMs: number[]): PerfSamples {
  return { frameMs, workMs, stepMs: [], stepsPerFrame: [], touchToStepMs: [], handlerToStepMs: [] };
}

describe('formatReadout', () => {
  const state = { quality: 'low', qualitySource: 'device', probedNext: null, pixelRatio: 1.5 } as const;

  it('shows fps, the gap and work percentiles, the tier with its source, and the pixel ratio', () => {
    const frames = Array.from({ length: 400 }, () => 16.7);
    const work = Array.from({ length: 400 }, () => 1.25);
    expect(formatReadout(samples(frames, work), state)).toBe(
      'last 5 s\n60 fps, gap p50 16.7 p95 16.7 ms\nwork p95 1.25 ms\nlow (device), ratio 1.50',
    );
  });

  it('reads 0 fps before any frame has run', () => {
    expect(formatReadout(samples([], []), state).split('\n')[1]).toBe('0 fps, gap p50 0.0 p95 0.0 ms');
  });

  it('only counts the last 5 s', () => {
    const frames = [...Array.from({ length: 100 }, () => 100), ...Array.from({ length: 300 }, () => 20)];
    expect(formatReadout(samples(frames, frames.map(() => 1)), state).split('\n')[1]).toBe('50 fps, gap p50 20.0 p95 20.0 ms');
  });

  it('leaves a gap over 1 s out of the window', () => {
    const frames = [...Array.from({ length: 100 }, () => 20), 30000, ...Array.from({ length: 50 }, () => 20)];
    expect(formatReadout(samples(frames, frames.map(() => 1)), state).split('\n')[1]).toBe('50 fps, gap p50 20.0 p95 20.0 ms');
  });

  it('includes the frame that crosses 5 s and no older one', () => {
    const frames = [10, 500, ...Array.from({ length: 49 }, () => 100)];
    expect(formatReadout(samples(frames, frames.map(() => 1)), state).split('\n')[1]).toBe('9 fps, gap p50 100.0 p95 100.0 ms');
  });

  it('says what the probe saved for the next launch', () => {
    const line = formatReadout(samples([], []), { ...state, quality: 'high', probedNext: 'low' }).split('\n')[3];
    expect(line).toBe('high (device, probe: low next), ratio 1.50');
  });
});
