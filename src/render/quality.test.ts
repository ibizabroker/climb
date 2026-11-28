import { describe, expect, it } from 'vitest';
import { qualityNamed } from './quality';

describe('qualityNamed', () => {
  it('reads low from ?quality=low', () => {
    expect(qualityNamed('low').name).toBe('low');
  });

  it('falls back to high for a missing or unknown value', () => {
    expect(qualityNamed(null).name).toBe('high');
    expect(qualityNamed('ultra').name).toBe('high');
  });

  it('spends less on every expensive part at low', () => {
    const low = qualityNamed('low');
    const high = qualityNamed('high');
    expect(low.bloom.scale).toBeLessThan(high.bloom.scale);
    expect(low.particles.back + low.particles.front).toBeLessThan(high.particles.back + high.particles.front);
    expect(low.fogBands).toBeLessThan(high.fogBands);
    expect(low.sceneryLayers).toBeLessThan(high.sceneryLayers);
  });
});
