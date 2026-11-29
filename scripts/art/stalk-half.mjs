// Writes a half-size copy of each stalk atlas, `stalk-*-half.webp`, for quality low: each texel is the rounded mean
// of a 2x2 block, which is what the GPU's first mip would hold, so the look matches full size seen from a little
// further away. Rerun it after `scripts/art/stalk-fungi.py` and `scripts/art/webp.mjs`. Needs `dwebp` and `cwebp`.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = new URL('../../src/art/fungi/', import.meta.url).pathname;
const scratch = mkdtempSync(join(tmpdir(), 'stalk-half-'));

function readPam(path) {
  const bytes = readFileSync(path);
  const end = bytes.indexOf('ENDHDR\n') + 'ENDHDR\n'.length;
  const header = Object.fromEntries(bytes.subarray(0, end).toString().split('\n').map((line) => line.split(' ')));
  return { width: +header.WIDTH, height: +header.HEIGHT, pixels: bytes.subarray(end) };
}

function halve({ width, height, pixels }) {
  const [w, h] = [width / 2, height / 2];
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 4; c++) {
        const at = (dx, dy) => pixels[((2 * y + dy) * width + 2 * x + dx) * 4 + c];
        out[(y * w + x) * 4 + c] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1) + 2) >> 2;
      }
    }
  }
  return { width: w, height: h, pixels: out };
}

try {
  for (const name of ['stalk-stipe', 'stalk-cards']) {
    const pam = join(scratch, `${name}.pam`);
    execFileSync('dwebp', ['-quiet', '-pam', join(dir, `${name}.webp`), '-o', pam]);
    const half = halve(readPam(pam));
    const header = `P7\nWIDTH ${half.width}\nHEIGHT ${half.height}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`;
    const halfPam = join(scratch, `${name}-half.pam`);
    writeFileSync(halfPam, Buffer.concat([Buffer.from(header), half.pixels]));
    const webp = join(dir, `${name}-half.webp`);
    execFileSync('cwebp', ['-quiet', '-lossless', '-exact', '-z', '9', halfPam, '-o', webp]);
    console.log(`${name}-half.webp: ${half.width}x${half.height}, ${statSync(webp).size} bytes`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
