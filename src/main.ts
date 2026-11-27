import { copyText } from './debug/clipboard';
import { installDebugHook } from './debug/hook';
import { createPanel } from './debug/panel';
import { parseReplay } from './debug/replay-json';
import { loadTouch, loadTuning, saveTouch, saveTuning } from './debug/storage';
import { cameraView, columnDrawHeight, followCamera, type CameraState } from './game/camera';
import { createLoop, STEP_HZ } from './game/loop';
import { createPressLatency } from './game/press-latency';
import { CLEAR, fadeOpacity, stepFade } from './game/respawn';
import { createIntents } from './input/intents';
import { bindKeyboard } from './input/keyboard';
import { createInputScript } from './input/script';
import { createTouchControls } from './input/touch';
import { TEST_TOWER } from './level/chunks/test-tower';
import { createGreybox } from './render/greybox';
import { createHud } from './render/hud';
import { createStage } from './render/stage';
import { PLAYER_BODY, spawnPlayer, stepPlayer } from './sim/player';
import { playReplay, recordReplay, type Replay, type ReplayRecorder } from './sim/replay';
import type { Tuning } from './sim/tuning';
import type { Player } from './sim/types';
import { meterHeight, TEST_ROOM, worldOf } from './sim/world';

const container = document.getElementById('app');
if (!container) throw new Error('missing #app');

const parseStarted = performance.now();
const world =
  new URLSearchParams(location.search).get('world') === 'test-room' ? TEST_ROOM : worldOf(TEST_TOWER);
const parseMs = performance.now() - parseStarted;
const tuning: { -readonly [K in keyof Tuning]: Tuning[K] } = { ...loadTuning() };

const stage = createStage(container, columnDrawHeight(world.height));
const hud = createHud(container);
const greybox = createGreybox(stage.scene, world, PLAYER_BODY);
const intents = createIntents();
bindKeyboard(window, intents);
const inputScript = createInputScript(intents);
const touchSettings = { ...loadTouch() };
const pressLatency = createPressLatency();
const touchControls = createTouchControls(container, intents, touchSettings, (at) => pressLatency.pressed(at, performance.now()));

type Session =
  | { readonly kind: 'live' }
  | { readonly kind: 'recording'; readonly recorder: ReplayRecorder }
  | { readonly kind: 'playing'; readonly trace: readonly Player[]; index: number };

let tick = 0;
let previous = spawnPlayer(world);
let current = previous;
let session: Session = { kind: 'live' };
let lastReplay: Replay | null = null;
let fade = CLEAR;
let best = 0;

const viewOf = () => cameraView(stage.getViewport().visibleHeight, world.height, tuning);
const startingCamera = (): CameraState => ({ y: viewOf().minY });
let camera = startingCamera();

const restartAt = (spawn: Replay['spawn']): void => {
  previous = current = spawnPlayer({ ...world, spawn });
  camera = startingCamera();
  fade = CLEAR;
};

function startRecording(): void {
  restartAt(world.spawn);
  session = { kind: 'recording', recorder: recordReplay(world, tuning) };
  panel.setStatus('recording');
}

function stopRecording(): void {
  if (session.kind !== 'recording') return;
  lastReplay = session.recorder.finish();
  session = { kind: 'live' };
  panel.setStatus(`recorded ${lastReplay.frames.length} steps`);
}

function play(replay: Replay): void {
  restartAt(replay.spawn);
  session = { kind: 'playing', trace: playReplay(replay, world), index: 0 };
  panel.setStatus('replaying');
}

const panel = createPanel({
  live: tuning,
  onTuningChange: () => {
    saveTuning(tuning);
    if (session.kind === 'recording') {
      session = { kind: 'live' };
      panel.setStatus('tuning edited, recording discarded');
    }
  },
  replay: {
    start: startRecording,
    stop: stopRecording,
    playLast: () => {
      if (lastReplay) play(lastReplay);
      else panel.setStatus('nothing recorded');
    },
  },
  touch: {
    settings: touchSettings,
    onChange: () => {
      saveTouch(touchSettings);
      touchControls.setSettings(touchSettings);
    },
  },
  copyText: (text) => void copyText(text),
  startOpen: new URLSearchParams(location.search).has('debug'),
  startCollapsed: window.matchMedia('(pointer: coarse)').matches,
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'Backquote') panel.toggle();
});

const recorder = installDebugHook({
  getState: () => ({
    tick,
    viewport: stage.getViewport(),
    player: current,
    camera,
    meter: { height: meterHeight(current, world), best, top: world.height - world.spawn.y },
    fade,
    parseMs,
    drawCalls: stage.drawCalls(),
    body: PLAYER_BODY,
    world,
    tuning,
    replay: {
      mode: session.kind,
      step:
        session.kind === 'playing'
          ? session.index
          : session.kind === 'recording'
            ? session.recorder.length()
            : 0,
    },
  }),
  scriptInput: (events) => {
    inputScript.schedule(events, tick);
    return tick;
  },
  loadReplay: (json) => {
    lastReplay = parseReplay(json, world);
    play(lastReplay);
  },
  lastReplay: () => (lastReplay ? JSON.stringify(lastReplay) : null),
});

let batchStart = 0;
let batchEnd = 0;
let batchSteps = 0;

const loop = createLoop({
  step: (stepTime) => {
    if (batchSteps === 0) batchStart = performance.now();
    inputScript.feed(tick, stepTime);
    const frame = intents.sampleFrame(stepTime);
    for (const latency of pressLatency.stepped(stepTime, performance.now())) {
      recorder.recordPressLatency(latency);
    }
    previous = current;
    if (session.kind === 'playing') {
      const next = session.trace[session.index];
      if (next) {
        current = next;
        session.index++;
      } else {
        session = { kind: 'live' };
        panel.setStatus('replay finished');
      }
    } else {
      if (session.kind === 'recording') session.recorder.push(frame);
      current = stepPlayer(current, frame, world, tuning);
    }
    const faded = stepFade(fade, current.mode.kind === 'dead');
    fade = faded.fade;
    if (faded.respawn) {
      previous = current = spawnPlayer(world);
      camera = startingCamera();
    }
    camera = followCamera(camera, current, viewOf());
    best = Math.max(best, meterHeight(current, world));
    tick++;
    batchSteps++;
    batchEnd = performance.now();
  },
  render: (alpha) => {
    greybox.draw(previous, current, alpha);
    stage.setCameraY(camera.y);
    hud.update({
      height: meterHeight(current, world),
      best,
      fade: fadeOpacity(fade),
      viewport: stage.getViewport(),
    });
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
