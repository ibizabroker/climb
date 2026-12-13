import { ACTIONS, PAUSE_ALWAYS, keyName, type Action, type Bindings, type KeyCode } from '../input/bindings';
import { TOUCH_OPACITY_RANGE, TOUCH_SCALE_RANGE } from '../input/touch';
import type { Lantern } from '../level/entities';
import { stateAt, type RunMode, type RunState } from '../sim/run-types';
import type { World } from '../sim/world';
import { VOLUME_RANGE, type QualitySetting, type Settings } from '../store/settings';
import type { AppAction, AppState } from './app';

export type Range = { readonly min: number; readonly max: number };

export const MODE_NAMES: Readonly<Record<RunMode, string>> = { normal: 'Normal', gamer: 'Gamer' };

export const ACTION_NAMES: Readonly<Record<Action, string>> = { left: 'Move left', right: 'Move right', jump: 'Jump', dash: 'Dash', pause: 'Pause' };

export const slotLabel = (action: Action, key: KeyCode): string => `${ACTION_NAMES[action]}: ${keyName(key)}`;

/** What a shelf opens that is no screen of the app's own: the Global Standings, over the title. */
export interface OpenAction {
  readonly kind: 'standings';
}

export type Item =
  | { readonly kind: 'shelf'; readonly id: string; readonly label: string; readonly note?: string; readonly action: AppAction | OpenAction }
  | { readonly kind: 'card'; readonly id: string; readonly label: string; readonly action: AppAction }
  | { readonly kind: 'pill'; readonly id: string; readonly label: string; readonly action: AppAction }
  | {
      readonly kind: 'slider';
      readonly id: string;
      readonly label: string;
      readonly range: Range;
      readonly get: (s: Settings) => number;
      readonly set: (s: Settings, value: number) => Settings;
      readonly show: (s: Settings) => string;
    }
  | { readonly kind: 'choice'; readonly id: string; readonly label: string; readonly name: string; readonly value: QualitySetting }
  | { readonly kind: 'key'; readonly id: string; readonly label: string; readonly action: Action; readonly slot: number; readonly key: KeyCode }
  | { readonly kind: 'reset'; readonly id: string; readonly label: string };

export interface Row {
  readonly caption?: string;
  readonly items: readonly Item[];
}

export type MenuKind = Exclude<AppState['kind'], 'playing' | 'learning' | 'scene' | 'film' | 'finished' | 'crossing'>;

export interface Hint {
  readonly caps: readonly string[];
  readonly text: string;
}

export type Panel = 'climb' | 'keys';

export interface ScreenModel {
  readonly head: { readonly kind: 'wordmark' } | { readonly kind: 'title'; readonly title: string; readonly note?: string };
  readonly rows: readonly Row[];
  readonly start?: string;
  readonly hints: readonly Hint[];
  readonly touchHint: string | null;
  readonly panels: readonly Panel[];
}

export interface LanternMark {
  readonly at: number;
  readonly passed: boolean;
  readonly checkpoint: boolean;
}

export interface ClimbView {
  readonly biome: string;
  readonly mode: RunMode;
  readonly lanterns: readonly LanternMark[];
  readonly umbo: number;
}

export function biomeName(worldId: string): string {
  const match = /^biome-(\d+)$/.exec(worldId);
  return match ? `Biome ${match[1]}` : worldId;
}

const byHeight = (lanterns: readonly Lantern[]): Lantern[] => [...lanterns].sort((a, b) => a.base.y - b.base.y);

const along = (y: number, world: World): number => {
  const span = world.height - world.spawn.y;
  return span <= 0 ? 0 : Math.min(1, Math.max(0, (y - world.spawn.y) / span));
};

export function climbOf(run: RunState, world: World, worldId: string): ClimbView {
  const lanterns: LanternMark[] = [];
  if (run.mode === 'normal') {
    const checkpoint = run.checkpoint === null ? undefined : world.entities.lanterns[run.checkpoint];
    for (const lantern of byHeight(world.entities.lanterns)) {
      // A save lights only its checkpoint, so each lantern at or below it counts as passed. A dormant one counts only when kindled.
      const below = !lantern.dormant && checkpoint !== undefined && lantern.base.y <= checkpoint.base.y;
      lanterns.push({ at: along(lantern.base.y, world), passed: stateAt(run.lit, lantern.index) || below, checkpoint: lantern === checkpoint });
    }
  }
  return { biome: biomeName(worldId), mode: run.mode, lanterns, umbo: along(run.player.pos.y, world) };
}

function restartShelf({ mode, lanterns }: ClimbView): Item {
  const shelf = { kind: 'shelf', id: 'restart', action: { kind: 'restart' } } as const;
  if (mode === 'gamer') return { ...shelf, label: 'Start over' };
  if (!lanterns.some((l) => l.checkpoint)) return { ...shelf, label: 'Back to the start' };
  return { ...shelf, label: 'Back to last lantern', note: 'This counts as a death' };
}

const percent = (v: number): string => `${Math.round(v * 100)}%`;

const QUALITY_NAMES: Readonly<Record<QualitySetting, string>> = { auto: 'Auto', low: 'Low', high: 'High' };
const qualityChoice = (value: QualitySetting): Item => ({
  kind: 'choice',
  id: `quality-${value}`,
  label: QUALITY_NAMES[value],
  name: `Graphics ${value === 'auto' ? 'automatic' : value}`,
  value,
});

const TOUCH_SIZE: Item = {
  kind: 'slider',
  id: 'touch-size',
  label: 'Button size',
  range: TOUCH_SCALE_RANGE,
  get: (s) => s.touch.scale,
  set: (s, scale) => ({ ...s, touch: { ...s.touch, scale } }),
  show: (s) => `${s.touch.scale.toFixed(1)}x`,
};

const TOUCH_OPACITY: Item = {
  kind: 'slider',
  id: 'touch-opacity',
  label: 'Button opacity',
  range: TOUCH_OPACITY_RANGE,
  get: (s) => s.touch.opacity,
  set: (s, opacity) => ({ ...s, touch: { ...s.touch, opacity } }),
  show: (s) => percent(s.touch.opacity),
};

const BACK: Item = { kind: 'pill', id: 'back', label: 'Back', action: { kind: 'back' } };

export interface MenuContext {
  readonly touch: boolean;
  readonly room: boolean;
  readonly save: boolean;
  /** The game can open the Global Standings from the title. */
  readonly standings: boolean;
  readonly climb: ClimbView;
  readonly bindings: Bindings;
}

const shelf = (id: string, label: string, action: AppAction | OpenAction): Row => ({ items: [{ kind: 'shelf', id, label, action }] });

const continueShelf = (c: MenuContext): Row[] =>
  c.save ? [shelf('continue', 'Continue', { kind: 'continue' })] : [];

export const SCREENS: { readonly [K in MenuKind]: (c: MenuContext) => ScreenModel } = {
  title: (c) => ({
    head: { kind: 'wordmark' },
    rows: [
      ...continueShelf(c),
      shelf('new-climb', 'New Climb', { kind: 'newClimb' }),
      ...(c.standings ? [shelf('standings', 'Global Standings', { kind: 'standings' })] : []),
      shelf('settings', 'Settings', { kind: 'settings' }),
    ],
    hints: [{ caps: ['↑', '↓'], text: 'choose' }, { caps: ['Enter'], text: 'select' }],
    touchHint: 'Tap to choose',
    panels: [],
  }),
  newClimb: () => ({
    head: { kind: 'wordmark' },
    rows: [
      {
        items: (['normal', 'gamer'] as const).map((mode): Item => ({
          kind: 'card',
          id: mode,
          label: MODE_NAMES[mode],
          action: { kind: 'start', mode },
        })),
      },
      { items: [BACK] },
    ],
    start: 'normal',
    hints: [{ caps: ['←', '→'], text: 'pick' }, { caps: ['Enter'], text: 'select' }, { caps: ['Esc'], text: 'back' }],
    touchHint: null,
    panels: [],
  }),
  paused: (c) => {
    const panels = c.room && !c.touch;
    return {
      head: { kind: 'title', title: 'Paused', note: `${c.climb.biome} · ${MODE_NAMES[c.climb.mode]}` },
      rows: [
        shelf('resume', 'Resume', { kind: 'resume' }),
        { items: [restartShelf(c.climb)] },
        shelf('settings', 'Settings', { kind: 'settings' }),
        shelf('quit', 'Quit to title', { kind: 'quit' }),
        ...(panels ? [{ items: [{ kind: 'pill', id: 'change-keys', label: 'Change keys', action: { kind: 'controls' } } as const] }] : []),
      ],
      hints: [{ caps: ['↑', '↓'], text: 'choose' }, { caps: ['Enter'], text: 'select' }, { caps: ['Esc'], text: 'resume' }],
      touchHint: null,
      panels: panels ? ['climb', 'keys'] : [],
    };
  },
  settings: (c) => ({
    head: { kind: 'title', title: 'Settings' },
    rows: [
      { items: [{ kind: 'slider', id: 'music', label: 'Music', range: VOLUME_RANGE, get: (s) => s.music, set: (s, music) => ({ ...s, music }), show: (s) => percent(s.music) }] },
      { items: [{ kind: 'slider', id: 'sfx', label: 'Sound effects', range: VOLUME_RANGE, get: (s) => s.sfx, set: (s, sfx) => ({ ...s, sfx }), show: (s) => percent(s.sfx) }] },
      { caption: 'Graphics', items: (['auto', 'low', 'high'] as const).map(qualityChoice) },
      ...(c.touch
        ? [
            { items: [TOUCH_SIZE] },
            { items: [TOUCH_OPACITY] },
          ]
        : [shelf('controls', 'Controls', { kind: 'controls' })]),
      { items: [BACK] },
    ],
    hints: [{ caps: ['↑', '↓'], text: 'choose' }, { caps: ['←', '→'], text: 'adjust' }, { caps: ['Esc'], text: 'back' }],
    touchHint: null,
    panels: [],
  }),
  controls: (c) => ({
    head: { kind: 'title', title: 'Controls', note: 'Pick a key, then press its new one' },
    rows: [
      ...ACTIONS.map((action): Row => ({
        caption: ACTION_NAMES[action],
        items: c.bindings[action].map((key, slot): Item => ({ kind: 'key', id: `${action}-${slot}`, label: slotLabel(action, key), action, slot, key })),
      })),
      { items: [{ kind: 'reset', id: 'reset', label: 'Reset controls' }, BACK] },
    ],
    hints: [{ caps: ['Enter'], text: 'pick, then press a key' }, { caps: ['Esc'], text: 'cancel or back' }],
    touchHint: null,
    panels: [],
  }),
};

export interface KeyLine {
  readonly name: string;
  readonly caps: readonly KeyCode[];
  readonly words?: string;
}

/** Move interleaves its two directions as the caps sit on a keyboard. */
export function keyLines(bindings: Bindings): KeyLine[] {
  const move = bindings.left.flatMap((left, i) => [left, ...(bindings.right[i] === undefined ? [] : [bindings.right[i] as KeyCode])]);
  return [
    { name: 'Move', caps: move },
    { name: 'Jump', caps: bindings.jump },
    { name: 'Dash', caps: bindings.dash },
    { name: 'Glide', caps: [], words: 'hold Jump in the air' },
    { name: 'Pause', caps: [...bindings.pause, PAUSE_ALWAYS] },
  ];
}
