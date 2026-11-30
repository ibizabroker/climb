// Measures each hero card's light cone (green light where the card has no body) and prints the gain, capped at 2,
// that brings every species' cone to one target brightness. Run after the hero atlas changes, and copy the gains into
// CONE_GAIN in src/render/heroes.ts: `node scripts/art/cone-balance.mjs`. Needs `dwebp` (brew install webp).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const dir = new URL('../../src/art/fungi/', import.meta.url).pathname;
const { columns, rows, cards } = JSON.parse(readFileSync(`${dir}heroes.json`, 'utf8'));
const pam = execFileSync('dwebp', ['-quiet', '-pam', `${dir}heroes.webp`, '-o', '-'], { maxBuffer: 1 << 28 });
const header = pam.subarray(0, pam.indexOf('ENDHDR\n') + 7).toString();
const width = Number(/WIDTH (\d+)/.exec(header)?.[1]);
const height = Number(/HEIGHT (\d+)/.exec(header)?.[1]);
const pixels = pam.subarray(header.length);
const cellW = width / columns;
const cellH = height / rows;

const stats = cards.map(({ name }, i) => {
  const lit = [];
  // Cards fill the grid row by row from the top of the image.
  const [cx, cy] = [i % columns, Math.floor(i / columns)];
  for (let y = Math.round(cy * cellH); y < Math.round((cy + 1) * cellH); y++) {
    for (let x = Math.round(cx * cellW); x < Math.round((cx + 1) * cellW); x++) {
      const at = (y * width + x) * 4;
      const cone = (pixels[at + 1] / 255) ** 2 * (1 - pixels[at + 2] / 255);
      if (cone > 0.004) lit.push(cone);
    }
  }
  lit.sort((a, b) => a - b);
  // The cone's bright core decides how it reads, so the gain matches the 90th percentile of its lit texels.
  const core = lit[Math.floor(lit.length * 0.9)] ?? 0;
  return { name, texels: lit.length, mean: lit.reduce((s, v) => s + v, 0) / (lit.length || 1), core };
});
// The median core of the pass-8 atlas. A fixed target, not this atlas's median, so dimming one species' cone doesn't
// dim every other species' cone with it.
const TARGET = 0.07;
for (const { name, texels, mean, core } of stats) {
  console.log(`${name.padEnd(9)} texels ${String(texels).padStart(7)}  mean ${mean.toFixed(3)}  p90 ${core.toFixed(3)}  gain ${Math.min(2, TARGET / core).toFixed(2)}`);
}
