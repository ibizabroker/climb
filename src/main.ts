import { installDebugHook } from './debug/hook';
import { createLoop, STEP_HZ } from './game/loop';
import { createIntents } from './input/intents';
import { bindKeyboard } from './input/keyboard';
import { createInputScript } from './input/script';
import { createGreybox } from './render/greybox';
import { createStage } from './render/stage';
import { PLAYER_BODY, spawnPlayer, stepPlayer } from './sim/player';
import { DEFAULT_TUNING } from './sim/tuning';
import { TEST_ROOM } from './sim/world';

const container = document.getElementById('app');
if (!container) throw new Error('missing #app');

const world = TEST_ROOM;
const tuning = DEFAULT_TUNING;

const stage = createStage(container);
const greybox = createGreybox(stage.scene, world, PLAYER_BODY);
const intents = createIntents();
bindKeyboard(window, intents);
const inputScript = createInputScript(intents);

let tick = 0;
let previous = spawnPlayer(world);
let current = previous;

const recorder = installDebugHook({
  getState: () => ({
    tick,
    viewport: stage.getViewport(),
    player: current,
    body: PLAYER_BODY,
    world,
    tuning,
  }),
  scriptInput: (events) => {
    inputScript.schedule(events, tick);
    return tick;
  },
});

let batchStart = 0;
let batchEnd = 0;
let batchSteps = 0;

const loop = createLoop({
  step: (stepTime) => {
    if (batchSteps === 0) batchStart = performance.now();
    previous = current;
    inputScript.feed(tick, stepTime);
    current = stepPlayer(current, intents.sampleFrame(stepTime), world, tuning);
    tick++;
    batchSteps++;
    batchEnd = performance.now();
  },
  render: (alpha) => {
    greybox.draw(previous, current, alpha);
    stage.render();
  },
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
