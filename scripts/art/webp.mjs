// Re-encodes every PNG atlas under src/art/fungi as lossless WebP, pixel for pixel, and deletes the PNG.
// Run it after an art script writes a new atlas: `node scripts/art/webp.mjs`. Needs `cwebp` (brew install webp).
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

const dir = new URL('../../src/art/fungi/', import.meta.url).pathname;
for (const name of readdirSync(dir).filter((f) => f.endsWith('.png') && !f.startsWith('_'))) {
  const png = join(dir, name);
  const webp = png.replace(/\.png$/, '.webp');
  execFileSync('cwebp', ['-quiet', '-lossless', '-exact', '-z', '9', png, '-o', webp]);
  console.log(`${name}: ${statSync(png).size} -> ${statSync(webp).size} bytes`);
  unlinkSync(png);
}
