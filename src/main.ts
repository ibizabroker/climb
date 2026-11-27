import { installDebugHook } from './debug/hook';
import { createLoop, STEP_HZ } from './game/loop';
import { createStage } from './render/stage';

const container = document.getElementById('app');
if (!container) throw new Error('missing #app');

const stage = createStage(container);
let tick = 0;

const recorder = installDebugHook(() => ({
  tick,
  viewport: stage.getViewport(),
}));

let batchStart = 0;
let batchEnd = 0;
let batchSteps = 0;

const loop = createLoop({
  step: () => {
    if (batchSteps === 0) batchStart = performance.now();
    tick++;
    batchSteps++;
    batchEnd = performance.now();
  },
  render: () => stage.render(),
  now: () => performance.now(),
});

document.addEventListener('gesturestart', (event) => event.preventDefault());

let lastFrameAt = performance.now();
function onFrame(): void {
  const started = performance.now();
  batchSteps = 0;
  const steps = loop.frame();
  const finished = performance.now();
  const stepMs = steps > 0 ? (batchEnd - batchStart) / steps : 0;
  recorder.recordFrame(started - lastFrameAt, finished - started, steps, stepMs);
  lastFrameAt = started;
  requestAnimationFrame(onFrame);
}

if (new URLSearchParams(location.search).has('perf')) {
  void import('./debug/readout').then(({ mountReadout }) => mountReadout());
}

console.log(`climb: loop ${STEP_HZ}Hz`);
requestAnimationFrame(onFrame);
