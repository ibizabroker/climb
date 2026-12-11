import { ACTIONS, PAUSE_ALWAYS, keyName, type Action, type Bindings, type KeyCode } from '../input/bindings';
import { TOUCH_OPACITY_RANGE, TOUCH_SCALE_RANGE } from '../input/touch';
import type { Lantern } from '../level/entities';
import { stateAt, type RunMode, type RunState } from '../sim/run-types';
import type { World } from '../sim/world';
import { VOLUME_RANGE, type QualitySetting, type Settings } from '../store/settings';
import type { AppAction, AppState } from './app';

export type Range = { readonly min: number; readonly max: number };

export const MODE_NAMES: Readonly<Record<RunMode, string>> = { normal: 'Normal', gamer: 'Gamer' };
const MODE_NOTES: Readonly<Record<RunMode, string>> = { normal: 'Lanterns keep your place', gamer: 'No lanterns. Beat your time' };

export const ACTION_NAMES: Readonly<Record<Action, string>> = { left: 'Move left', right: 'Move right', jump: 'Jump', dash: 'Dash', pause: 'Pause' };

export const slotLabel = (action: Action, key: KeyCode): string => `${ACTION_NAMES[action]}: ${keyName(key)}`;

export type Item =
  | { readonly kind: 'shelf'; readonly id: string; readonly label: string; readonly note: string; readonly action: AppAction }
  | { readonly kind: 'card'; readonly id: string; readonly label: string; readonly note: string; readonly action: AppAction }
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

export type MenuKind = Exclude<AppState['kind'], 'playing' | 'learning' | 'scene' | 'finished' | 'crossing'>;

export interface Hint {
  readonly caps: readonly string[];
  readonly text: string;
}

export type Panel = 'climb' | 'keys';

export interface ScreenModel {
  readonly head: { readonly kind: 'wordmark' } | { readonly kind: 'title'; readonly title: string; readonly note: string };
  readonly rows: readonly Row[];
  readonly start?: string;
  readonly footnote?: string;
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
  readonly quitSaves: boolean;
}

export interface ContinueView {
  readonly biome: string;
  readonly lantern: { readonly number: number; readonly of: number } | null;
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

export function climbOf(run: RunState, world: World, worldId: string, quitSaves: boolean): ClimbView {
  const lanterns: LanternMark[] = [];
  if (run.mode === 'normal') {
    const checkpoint = run.checkpoint === null ? undefined : world.entities.lanterns[run.checkpoint];
    for (const lantern of byHeight(world.entities.lanterns)) {
      // A save lights only its checkpoint, so each lantern at or below it counts as passed. A dormant one counts only when kindled.
      const below = !lantern.dormant && checkpoint !== undefined && lantern.base.y <= checkpoint.base.y;
      lanterns.push({ at: along(lantern.base.y, world), passed: stateAt(run.lit, lantern.index) || below, checkpoint: lantern === checkpoint });
    }
  }
  return { biome: biomeName(worldId), mode: run.mode, lanterns, umbo: along(run.player.pos.y, world), quitSaves };
}

export function continueOf(checkpoint: number | null, world: World, worldId: string): ContinueView {
  const lanterns = byHeight(world.entities.lanterns);
  const at = checkpoint === null ? undefined : world.entities.lanterns[checkpoint];
  const number = at ? lanterns.indexOf(at) + 1 : 0;
  return { biome: biomeName(worldId), lantern: number > 0 ? { number, of: lanterns.length } : null };
}

/** A save holds only Normal climbs. */
export const continueNote = ({ biome, lantern }: ContinueView): string =>
  `${biome} · ${lantern ? `lantern ${lantern.number} of ${lantern.of}` : 'at the start'} · ${MODE_NAMES.normal}`;

const quitNote = ({ mode, quitSaves }: ClimbView): string =>
  quitSaves ? 'Your climb is saved' : mode === 'gamer' ? 'Gamer climbs are not saved' : 'Light a lantern to save';

const restartShelf = ({ mode, lanterns }: ClimbView): Item =>
  mode === 'gamer'
    ? { kind: 'shelf', id: 'restart', label: 'Start over', note: 'Back to the bottom, nothing kept', action: { kind: 'restart' } }
    : {
        kind: 'shelf',
        id: 'restart',
        label: lanterns.some((l) => l.checkpoint) ? 'Back to last lantern' : 'Back to the start',
        note: 'Keeps lanterns, powers, seeds',
        action: { kind: 'restart' },
      };

const percent = (v: number): string => `${Math.round(v * 100)}%`;

const settingsNote = (touch: boolean): string => `Sound · Graphics · ${touch ? 'Buttons' : 'Keys'}`;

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
  readonly continue: ContinueView | null;
  readonly climb: ClimbView;
  readonly bindings: Bindings;
}

const shelf = (id: string, label: string, note: string, action: AppAction): Row => ({ items: [{ kind: 'shelf', id, label, note, action }] });

const continueShelf = (c: MenuContext): Row[] =>
  c.continue ? [shelf('continue', 'Continue', continueNote(c.continue), { kind: 'continue' })] : [];

export const SCREENS: { readonly [K in MenuKind]: (c: MenuContext) => ScreenModel } = {
  title: (c) => ({
    head: { kind: 'wordmark' },
    rows: [
      ...continueShelf(c),
      shelf('new-climb', 'New Climb', 'Normal or Gamer', { kind: 'newClimb' }),
      shelf('settings', 'Settings', settingsNote(c.touch), { kind: 'settings' }),
    ],
    hints: [{ caps: ['↑', '↓'], text: 'hop to a ledge' }, { caps: ['Enter'], text: 'climb' }],
    touchHint: 'Tap a ledge to hop to it',
    panels: [],
  }),
  newClimb: (c) => ({
    head: { kind: 'wordmark' },
    rows: [
      ...continueShelf(c),
      shelf('new-climb', 'New Climb', 'Pick how you climb', { kind: 'back' }),
      {
        items: (['normal', 'gamer'] as const).map((mode): Item => ({
          kind: 'card',
          id: mode,
          label: MODE_NAMES[mode],
          note: MODE_NOTES[mode],
          action: { kind: 'start', mode },
        })),
      },
      { items: [BACK] },
    ],
    start: 'normal',
    footnote: c.continue ? 'Your saved climb is kept until a new Normal climb lights a lantern.' : undefined,
    hints: [{ caps: ['←', '→'], text: 'pick' }, { caps: ['Enter'], text: 'start' }, { caps: ['Esc'], text: 'back' }],
    touchHint: null,
    panels: [],
  }),
  paused: (c) => {
    const panels = c.room && !c.touch;
    return {
      head: { kind: 'title', title: 'Paused', note: `${c.climb.biome} · ${MODE_NAMES[c.climb.mode]}` },
      rows: [
        shelf('resume', 'Resume', 'Back to the climb, right here', { kind: 'resume' }),
        { items: [restartShelf(c.climb)] },
        shelf('settings', 'Settings', settingsNote(c.touch), { kind: 'settings' }),
        shelf('quit', 'Quit to title', quitNote(c.climb), { kind: 'quit' }),
        ...(panels ? [{ items: [{ kind: 'pill', id: 'change-keys', label: 'Change keys', action: { kind: 'controls' } } as const] }] : []),
      ],
      hints: [{ caps: ['↑', '↓'], text: 'choose' }, { caps: ['Enter'], text: 'pick' }, { caps: ['Esc'], text: 'resume' }],
      touchHint: null,
      panels: panels ? ['climb', 'keys'] : [],
    };
  },
  settings: (c) => ({
    head: { kind: 'title', title: 'Settings', note: settingsNote(c.touch) },
    rows: [
      { items: [{ kind: 'slider', id: 'music', label: 'Music', range: VOLUME_RANGE, get: (s) => s.music, set: (s, music) => ({ ...s, music }), show: (s) => percent(s.music) }] },
      { items: [{ kind: 'slider', id: 'sfx', label: 'Sound effects', range: VOLUME_RANGE, get: (s) => s.sfx, set: (s, sfx) => ({ ...s, sfx }), show: (s) => percent(s.sfx) }] },
      { caption: 'Graphics', items: (['auto', 'low', 'high'] as const).map(qualityChoice) },
      ...(c.touch
        ? [
            { items: [TOUCH_SIZE] },
            { items: [TOUCH_OPACITY] },
          ]
        : [shelf('controls', 'Controls', 'Change which keys do what', { kind: 'controls' })]),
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
