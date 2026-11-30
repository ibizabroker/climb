import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  LEGACY_TOUCH_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  loadSettings,
  parseSettings,
  storedQuality,
} from './settings';

describe('parseSettings', () => {
  it('returns defaults when nothing is stored', () => {
    expect(parseSettings(null, null)).toEqual(DEFAULT_SETTINGS);
  });

  it.each(['not json', '[1]', '42', 'null'])('defaults everything for %s', (raw) => {
    expect(parseSettings(raw, null)).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps every valid field and defaults only the corrupt one', () => {
    const stored = { music: 0, sfx: 0.3, quality: 'low', touch: { scale: 1.5, opacity: 0.2 } };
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

describe('storedQuality', () => {
  it('keeps the tier climb.quality remembers under Auto, so an old value carries over', () => {
    expect(storedQuality('auto', 'low')).toBe('low');
    expect(storedQuality('auto', null)).toBeNull();
  });

  it('lets an explicit tier win over the remembered one', () => {
    expect(storedQuality('high', 'low')).toBe('high');
    expect(storedQuality('low', 'high')).toBe('low');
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
