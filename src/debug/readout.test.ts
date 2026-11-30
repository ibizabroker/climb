import { describe, expect, it } from 'vitest';
import type { PerfSamples } from './hook';
import { formatReadout } from './readout';

function samples(frameMs: number[], workMs: number[]): PerfSamples {
  return { frameMs, workMs, stepMs: [], stepsPerFrame: [], touchToStepMs: [], handlerToStepMs: [] };
}

describe('formatReadout', () => {
  const state = { quality: 'low', qualitySource: 'device', pixelRatio: 1.5 } as const;

  it('shows fps, the gap and work percentiles, the tier with its source, and the pixel ratio', () => {
    const frames = Array.from({ length: 400 }, () => 16.7);
    const work = Array.from({ length: 400 }, () => 1.25);
    expect(formatReadout(samples(frames, work), state)).toBe(
      '60 fps, gap p50 16.7 p95 16.7 ms\nwork p95 1.25 ms (last 5 s)\nlow (device), ratio 1.50',
    );
  });

  it('reads 0 fps before any frame has run', () => {
    expect(formatReadout(samples([], []), state).split('\n')[0]).toBe('0 fps, gap p50 0.0 p95 0.0 ms');
  });

  it('only counts the last 5 s', () => {
    const frames = [...Array.from({ length: 100 }, () => 100), ...Array.from({ length: 300 }, () => 20)];
    expect(formatReadout(samples(frames, frames.map(() => 1)), state).split('\n')[0]).toBe('50 fps, gap p50 20.0 p95 20.0 ms');
  });
});
