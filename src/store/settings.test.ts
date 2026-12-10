import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  LEGACY_TOUCH_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  loadSettings,
  parseSettings,
} from './settings';

describe('parseSettings', () => {
  it('returns defaults when nothing is stored', () => {
    expect(parseSettings(null, null)).toEqual(DEFAULT_SETTINGS);
  });

  it.each(['not json', '[1]', '42', 'null'])('defaults everything for %s', (raw) => {
    expect(parseSettings(raw, null)).toEqual(DEFAULT_SETTINGS);
  });

  it('loads an old save with no bindings, and defaults a corrupt one on its own', () => {
    const old = { music: 0.2, sfx: 0.4, quality: 'high', touch: { scale: 1, opacity: 0.5 } };
    expect(parseSettings(JSON.stringify(old), null)).toEqual({ ...old, bindings: DEFAULT_SETTINGS.bindings });
    const settings = parseSettings(JSON.stringify({ ...old, bindings: { jump: ['KeyJ'], left: 42, dash: ['KeyJ'] } }), null);
    expect(settings.bindings).toEqual(DEFAULT_SETTINGS.bindings);
    expect(settings.music).toBe(0.2);
    expect(parseSettings(JSON.stringify({ ...old, bindings: 'WASD' }), null).bindings).toEqual(DEFAULT_SETTINGS.bindings);
  });

  it('drops keys past an action\'s default count from a saved file', () => {
    const widened = { bindings: { ...DEFAULT_SETTINGS.bindings, dash: ['KeyX', 'KeyF', 'KeyC', 'KeyV'], pause: ['KeyP', 'KeyO'] } };
    expect(parseSettings(JSON.stringify(widened), null).bindings).toEqual(DEFAULT_SETTINGS.bindings);
  });

  it('keeps every valid field and defaults only the corrupt one', () => {
    const stored = { music: 0, sfx: 0.3, quality: 'low', touch: { scale: 1.5, opacity: 0.2 }, bindings: { ...DEFAULT_SETTINGS.bindings, jump: ['KeyJ', 'ArrowUp', 'KeyW', 'KeyZ'] } };
    expect(parseSettings(JSON.stringify(stored), null)).toEqual(stored);
    expect(parseSettings(JSON.stringify({ ...stored, music: 2 }), null)).toEqual({
      ...stored,
      music: DEFAULT_SETTINGS.music,
    });
    expect(parseSettings(JSON.stringify({ ...stored, quality: 'ultra' }), null).quality).toBe('auto');
    expect(parseSettings(JSON.stringify({ ...stored, touch: { scale: 9, opacity: 0.2 } }), null).touch).toEqual({
      scale: DEFAULT_SETTINGS.touch.scale,
      opacity: 0.2,
    });
  });

  it('migrates the touch buttons from climb.touch.v1 when no settings are stored', () => {
    const legacy = JSON.stringify({ scale: 1.3, opacity: 0.4 });
    expect(parseSettings(null, legacy)).toEqual({ ...DEFAULT_SETTINGS, touch: { scale: 1.3, opacity: 0.4 } });
  });

  it('ignores climb.touch.v1 once settings exist', () => {
    const legacy = JSON.stringify({ scale: 1.3, opacity: 0.4 });
    expect(parseSettings(JSON.stringify({ music: 0.5 }), legacy).touch).toEqual(DEFAULT_SETTINGS.touch);
  });
});

describe('loadSettings', () => {
  const legacy = JSON.stringify({ scale: 1.3, opacity: 0.4 });
  const stubStorage = (failWrites: boolean) => {
    const data = new Map([[LEGACY_TOUCH_STORAGE_KEY, legacy]]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (failWrites) throw new Error('quota');
        data.set(key, value);
      },
      removeItem: (key: string) => void data.delete(key),
    });
    return data;
  };

  afterEach(() => vi.unstubAllGlobals());

  it('moves climb.touch.v1 into settings and removes it once the save lands', () => {
    const data = stubStorage(false);
    expect(loadSettings().touch).toEqual({ scale: 1.3, opacity: 0.4 });
    expect(data.has(SETTINGS_STORAGE_KEY)).toBe(true);
    expect(data.has(LEGACY_TOUCH_STORAGE_KEY)).toBe(false);
  });

  it('keeps climb.touch.v1 when the save fails, so the next load can migrate it again', () => {
    const data = stubStorage(true);
    expect(loadSettings().touch).toEqual({ scale: 1.3, opacity: 0.4 });
    expect(data.get(LEGACY_TOUCH_STORAGE_KEY)).toBe(legacy);
  });
});
