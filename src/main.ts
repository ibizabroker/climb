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

const loop = createLoop({
  step: () => {
    const started = performance.now();
    tick++;
    recorder.recordStep(performance.now() - started);
  },
  render: () => stage.render(),
  now: () => performance.now(),
});

document.addEventListener('gesturestart', (event) => event.preventDefault());

let lastFrameAt = performance.now();
function onFrame(): void {
  const started = performance.now();
  const steps = loop.frame();
  const finished = performance.now();
  recorder.recordFrame(started - lastFrameAt, finished - started, steps);
  lastFrameAt = started;
  requestAnimationFrame(onFrame);
}

console.log(`climb: loop ${STEP_HZ}Hz`);
requestAnimationFrame(onFrame);
