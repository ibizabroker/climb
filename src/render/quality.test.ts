import { describe, expect, it } from 'vitest';
import { chooseQuality, deviceQuality, probedQuality, PROBE_SLOW_MS, type DeviceSignals } from './quality';

const DESKTOP: DeviceSignals = { coarsePointer: false, shortSide: 900, pixelRatio: 1, cores: 10, memoryGb: 8 };
const IPHONE_13: DeviceSignals = { coarsePointer: true, shortSide: 390, pixelRatio: 3, cores: 6 };
const PIXEL_7: DeviceSignals = { coarsePointer: true, shortSide: 412, pixelRatio: 2.625, cores: 8, memoryGb: 8 };

describe('deviceQuality', () => {
  it('starts desktops on high and phones on low', () => {
    expect(deviceQuality(DESKTOP)).toBe('high');
    expect(deviceQuality(IPHONE_13)).toBe('low');
    expect(deviceQuality(PIXEL_7)).toBe('low');
  });

  it('starts a desktop short on cores or memory on low', () => {
    expect(deviceQuality({ ...DESKTOP, cores: 4 })).toBe('low');
    expect(deviceQuality({ ...DESKTOP, memoryGb: 4 })).toBe('low');
  });

  it('keeps a tablet on high, and trusts a browser that hides cores and memory', () => {
    expect(deviceQuality({ coarsePointer: true, shortSide: 820, pixelRatio: 2, cores: 8 })).toBe('high');
    expect(deviceQuality({ coarsePointer: false, shortSide: 1080, pixelRatio: 2 })).toBe('high');
  });

  it('starts a small dense screen on low even without touch', () => {
    expect(deviceQuality({ coarsePointer: false, shortSide: 412, pixelRatio: 2.625 })).toBe('low');
  });
});

describe('chooseQuality', () => {
  it('takes ?quality= over the menu, the remembered choice and the device', () => {
    expect(chooseQuality('high', 'low', 'low:probe', PIXEL_7)).toEqual({ quality: 'high', source: 'query' });
    expect(chooseQuality('low', null, 'high:device', DESKTOP)).toEqual({ quality: 'low', source: 'query' });
  });

  it('takes the menu tier over the remembered one', () => {
    expect(chooseQuality(null, 'low', 'high:device', DESKTOP)).toEqual({ quality: 'low', source: 'menu' });
  });

  it('keeps what chose the remembered tier', () => {
    expect(chooseQuality(null, null, 'high:device', IPHONE_13)).toEqual({ quality: 'high', source: 'device' });
    expect(chooseQuality(null, null, 'low:probe', DESKTOP)).toEqual({ quality: 'low', source: 'probe' });
  });

  it('reads an old remembered value that lacks its origin as stored', () => {
    expect(chooseQuality(null, null, 'high', IPHONE_13)).toEqual({ quality: 'high', source: 'stored' });
  });

  it('falls back to the device for a missing or unknown name', () => {
    expect(chooseQuality('ultra', 'auto', 'medium:probe', IPHONE_13)).toEqual({ quality: 'low', source: 'device' });
    expect(chooseQuality(null, null, null, DESKTOP)).toEqual({ quality: 'high', source: 'device' });
  });
});

describe('probedQuality', () => {
  it('keeps high at 60 fps with a few hitches, and drops to low when most frames are slow', () => {
    const smooth = [...Array<number>(80).fill(16.7), ...Array<number>(10).fill(80)];
    expect(probedQuality(smooth)).toBe('high');
    expect(probedQuality(Array<number>(90).fill(PROBE_SLOW_MS + 8))).toBe('low');
  });
});
