import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('fungi atlases', () => {
  it('ship as lossless WebP: after an art script writes a PNG, run `node scripts/art/webp.mjs`', () => {
    const dir = new URL('../art/fungi/', import.meta.url);
    expect(readdirSync(dir).filter((name) => name.endsWith('.png'))).toEqual([]);
  });
});
