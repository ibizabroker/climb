import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { parseArgs } from './lib/browser.mjs';
import { diffPngs } from './lib/pixels.mjs';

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
  const result = await diffPngs(page, a, b);
  const { diffPng, ...stats } = result;
  if (stats.changed === 0) identical++;
  else if (flags.out && diffPng) writeFileSync(join(flags.out, name.replace('.png', '-diff.png')), Buffer.from(diffPng, 'base64'));
  console.log(JSON.stringify({ name, ...stats }));
}
await browser.close();
console.log(`compare-shots: ${identical} of ${names.length} identical`);
process.exitCode = names.length > 0 && identical === names.length ? 0 : 1;
