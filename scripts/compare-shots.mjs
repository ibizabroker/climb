import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { parseArgs } from './lib/browser.mjs';

const { positional, flags } = parseArgs(process.argv.slice(2), { valueFlags: ['out'] });
const [before, after] = positional;
if (!before || !after) {
  console.error('usage: node scripts/compare-shots.mjs <before-dir> <after-dir> [--out diff-dir]');
  process.exit(2);
}

const names = readdirSync(before).filter((name) => name.endsWith('.png') && readdirSync(after).includes(name));
const browser = await chromium.launch();
const page = await browser.newPage();
let identical = 0;
for (const name of names) {
  const [a, b] = [before, after].map((dir) => readFileSync(join(dir, name)).toString('base64'));
  const result = await page.evaluate(async ([a, b]) => {
    const pixels = async (b64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${b64}`;
      await image.decode();
      const canvas = new OffscreenCanvas(image.width, image.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, image.width, image.height);
    };
    const [x, y] = await Promise.all([pixels(a), pixels(b)]);
    if (x.width !== y.width || x.height !== y.height) return { sizeMismatch: [x.width, x.height, y.width, y.height] };
    const diff = new ImageData(x.width, x.height);
    let changed = 0;
    let maxDelta = 0;
    for (let i = 0; i < x.data.length; i += 4) {
      const delta = Math.max(...[0, 1, 2].map((c) => Math.abs(x.data[i + c] - y.data[i + c])));
      if (delta > 0) changed++;
      maxDelta = Math.max(maxDelta, delta);
      const shown = delta === 0 ? 0 : Math.min(255, 64 + delta * 16);
      diff.data.set([shown, shown, shown, 255], i);
    }
    const canvas = new OffscreenCanvas(x.width, x.height);
    canvas.getContext('2d').putImageData(diff, 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return { pixels: x.width * x.height, changed, maxDelta, diffPng: btoa(binary) };
  }, [a, b]);
  const { diffPng, ...stats } = result;
  if (stats.changed === 0) identical++;
  else if (flags.out && diffPng) writeFileSync(join(flags.out, name.replace('.png', '-diff.png')), Buffer.from(diffPng, 'base64'));
  console.log(JSON.stringify({ name, ...stats }));
}
await browser.close();
console.log(`compare-shots: ${identical} of ${names.length} identical`);
process.exitCode = names.length > 0 && identical === names.length ? 0 : 1;
