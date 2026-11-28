import GUI from 'lil-gui';
import {
  TOUCH_OPACITY_RANGE,
  TOUCH_SCALE_RANGE,
  type TouchSettings,
} from '../input/touch';
import { deriveFeel } from '../sim/feel';
import { DEFAULT_TUNING, TUNING_RANGES, type Tuning } from '../sim/tuning';

type MutableTuning = { -readonly [K in keyof Tuning]: Tuning[K] };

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
  readonly onCollisionBoxToggle: (visible: boolean) => void;
  readonly copyText: (text: string) => void;
  readonly startOpen: boolean;
  readonly startCollapsed: boolean;
  readonly touch: {
    readonly settings: TouchSettings;
    readonly onChange: () => void;
  };
}

export interface Panel {
  readonly toggle: () => void;
  /** Re-reads `live` into the controls and the derived numbers. */
  readonly refresh: () => void;
  readonly setStatus: (text: string) => void;
}

const PANEL_CSS = `
.lil-gui.lil-root { max-height: calc(100dvh - var(--touch-zone-height, 0px)); z-index: 10; }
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
    const { min, max, step } = TUNING_RANGES[key];
    tuningFolder
      .add(live, key, min, max, step)
      .onChange(() => {
        refreshDerived();
        options.onTuningChange();
      });
  }

  const touchFolder = gui.addFolder('Touch controls');
  touchFolder
    .add(options.touch.settings, 'scale', TOUCH_SCALE_RANGE.min, TOUCH_SCALE_RANGE.max, 0.05)
    .onChange(options.touch.onChange);
  touchFolder
    .add(options.touch.settings, 'opacity', TOUCH_OPACITY_RANGE.min, TOUCH_OPACITY_RANGE.max, 0.05)
    .onChange(options.touch.onChange);

  gui.add({ collisionBox: false }, 'collisionBox').name('collision box').onChange(options.onCollisionBoxToggle);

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
  if (options.startCollapsed) gui.close();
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
