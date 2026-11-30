import type { PerfSamples } from './hook';

/** Read directly rather than through getState, which clones the whole world. */
export interface ReadoutState {
  quality: 'low' | 'high';
  qualitySource: 'query' | 'stored' | 'device';
  pixelRatio: number;
}

const WINDOW_MS = 5000;
const REFRESH_MS = 500;

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
}

export function lastWindow(samples: PerfSamples): { frames: number[]; work: number[] } {
  let total = 0;
  let start = samples.frameMs.length;
  while (start > 0 && total < WINDOW_MS) {
    start--;
    total += samples.frameMs[start] ?? 0;
  }
  return { frames: samples.frameMs.slice(start), work: samples.workMs.slice(start) };
}

export function formatReadout(samples: PerfSamples, state: ReadoutState): string {
  const { frames, work } = lastWindow(samples);
  const seconds = frames.reduce((sum, gap) => sum + gap, 0) / 1000;
  const fps = seconds > 0 ? frames.length / seconds : 0;
  return (
    `${fps.toFixed(0)} fps, gap p50 ${percentile(frames, 50).toFixed(1)} p95 ${percentile(frames, 95).toFixed(1)} ms\n` +
    `work p95 ${percentile(work, 95).toFixed(2)} ms (last 5 s)\n` +
    `${state.quality} (${state.qualitySource}), ratio ${state.pixelRatio.toFixed(2)}`
  );
}

export function mountReadout(state: () => ReadoutState): void {
  const element = document.createElement('pre');
  element.style.cssText =
    'position:fixed;left:4px;top:4px;margin:0;padding:4px 6px;font:11px monospace;' +
    'color:#9f9;background:rgba(0,0,0,0.7);pointer-events:none;z-index:10';
  document.body.appendChild(element);
  setInterval(() => {
    const perf = window.__climb?.perf();
    if (!perf) return;
    element.textContent = formatReadout(perf, state());
  }, REFRESH_MS);
}
