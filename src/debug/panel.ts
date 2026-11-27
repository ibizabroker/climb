import GUI from 'lil-gui';
import { deriveFeel } from '../sim/feel';
import { DEFAULT_TUNING, type Tuning } from '../sim/tuning';

type MutableTuning = { -readonly [K in keyof Tuning]: Tuning[K] };

interface Range {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

const RANGES: Record<keyof Tuning, Range> = {
  runAcceleration: { min: 10, max: 300, step: 1 },
  runSpeed: { min: 2, max: 20, step: 0.1 },
  airControl: { min: 0, max: 1.5, step: 0.01 },
  gravity: { min: 10, max: 150, step: 0.5 },
  fallGravityMultiplier: { min: 0.5, max: 4, step: 0.05 },
  maxFallSpeed: { min: 5, max: 60, step: 0.5 },
  jumpVelocity: { min: 5, max: 40, step: 0.1 },
  jumpCutMultiplier: { min: 0, max: 1, step: 0.01 },
  coyoteMs: { min: 0, max: 300, step: 1 },
  jumpBufferMs: { min: 0, max: 300, step: 1 },
  wallSlideSpeed: { min: 0.5, max: 15, step: 0.1 },
  wallJumpVelocityX: { min: 0, max: 25, step: 0.1 },
  wallJumpVelocityY: { min: 0, max: 40, step: 0.1 },
  wallJumpLockMs: { min: 0, max: 500, step: 1 },
  cornerCorrection: { min: 0, max: 0.5, step: 0.01 },
};

const TUNING_KEYS = Object.keys(DEFAULT_TUNING) as (keyof Tuning)[];

export interface ReplayControls {
  readonly start: () => void;
  readonly stop: () => void;
  readonly playLast: () => void;
}

export interface PanelOptions {
  /** The object the simulation reads each step. The panel mutates it in place. */
  readonly live: MutableTuning;
  readonly onTuningChange: () => void;
  readonly replay: ReplayControls;
  readonly copyText: (text: string) => void;
  readonly startOpen: boolean;
}

export interface Panel {
  readonly toggle: () => void;
  /** Re-reads `live` into the controls and the derived numbers. */
  readonly refresh: () => void;
  readonly setStatus: (text: string) => void;
}

const PANEL_CSS = `
.lil-gui.lil-root { max-height: 100dvh; z-index: 10; }
`;

export function createPanel(options: PanelOptions): Panel {
  const { live } = options;
  const style = document.createElement('style');
  style.textContent = PANEL_CSS;
  document.head.append(style);

  const gui = new GUI({ title: 'Climb' });
  gui.domElement.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLInputElement) event.stopPropagation();
  });
  // A focused button would take Space as a click and keep the keys from the game.
  gui.domElement.addEventListener('click', (event) => {
    if (event.target instanceof HTMLButtonElement) event.target.blur();
  });

  const derived = { apexTiles: 0, timeToApexSeconds: 0, runningJumpReachTiles: 0 };
  const derivedFolder = gui.addFolder('Derived');
  const derivedControllers = [
    derivedFolder.add(derived, 'apexTiles').name('full-jump apex (tiles)'),
    derivedFolder.add(derived, 'timeToApexSeconds').name('time to apex (s)'),
    derivedFolder.add(derived, 'runningJumpReachTiles').name('running jump reach (tiles)'),
  ];
  for (const controller of derivedControllers) controller.disable().decimals(3);

  const refreshDerived = (): void => {
    Object.assign(derived, deriveFeel(live));
    for (const controller of derivedControllers) controller.updateDisplay();
  };

  const tuningFolder = gui.addFolder('Tuning');
  for (const key of TUNING_KEYS) {
    const { min, max, step } = RANGES[key];
    tuningFolder
      .add(live, key, min, max, step)
      .onChange(() => {
        refreshDerived();
        options.onTuningChange();
      });
  }

  const status = { text: 'idle' };
  const replayFolder = gui.addFolder('Replay');
  const statusController = replayFolder.add(status, 'text').name('status').disable();
  replayFolder.add({ run: options.replay.start }, 'run').name('Record');
  replayFolder.add({ run: options.replay.stop }, 'run').name('Stop');
  replayFolder.add({ run: options.replay.playLast }, 'run').name('Replay last');

  const refresh = (): void => {
    for (const controller of tuningFolder.controllersRecursive()) controller.updateDisplay();
    refreshDerived();
  };

  gui
    .add(
      {
        run: () => {
          Object.assign(live, DEFAULT_TUNING);
          refresh();
          options.onTuningChange();
        },
      },
      'run',
    )
    .name('Reset');
  gui
    .add({ run: () => options.copyText(JSON.stringify(live, null, 2)) }, 'run')
    .name('Copy JSON');

  refreshDerived();
  if (!options.startOpen) gui.hide();

  return {
    toggle: () => gui.show(gui._hidden),
    refresh,
    setStatus: (text) => {
      status.text = text;
      statusController.updateDisplay();
    },
  };
}
