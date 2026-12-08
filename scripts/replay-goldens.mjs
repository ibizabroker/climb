// Writes the end state of every committed replay, to the bit. With no argument it writes scripts/replays/goldens.json
// for every replay but Biome 2's and 3's, and src/game/replays.test.ts fails when one stops ending at its golden. With
// `-- biome-2` (or `-- biome-3`) it writes `biome-2-<name>.golden.json` beside each `biome-2-<name>.json`, removes each
// golden whose replay is gone, and leaves goldens.json alone; src/game/biome-2/replays.test.ts checks those.
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const GOLDENS = 'goldens.json';
const GOLDEN = '.golden.json';
const dir = new URL('./replays/', import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const target = process.argv[2];
if (target !== undefined && target !== 'biome-2' && target !== 'biome-3') {
  console.error('usage: npm run replays:update [-- biome-2 | biome-3]');
  process.exit(2);
}
const prefix = `${target}-`;

const files = readdirSync(dir).filter((file) => file.endsWith('.json')).sort();
const replays = files.filter((file) => file !== GOLDENS && !file.endsWith(GOLDEN) && (target === undefined ? !/^biome-[23]-/.test(file) : file.startsWith(prefix)));

const { module } = await runnerImport(new URL('../src/game/replay-golden.ts', import.meta.url).pathname, { root, logLevel: 'error' });
const goldens = Object.fromEntries(replays.map((file) => [file.slice(0, -'.json'.length), module.goldenOf(readFileSync(new URL(file, dir), 'utf8'))]));
const text = (value) => `${JSON.stringify(value, null, 2)}\n`;
if (target !== undefined) {
  for (const [name, golden] of Object.entries(goldens)) writeFileSync(new URL(`${name}${GOLDEN}`, dir), text(golden));
  for (const file of files.filter((f) => f.startsWith(prefix) && f.endsWith(GOLDEN) && !Object.hasOwn(goldens, f.slice(0, -GOLDEN.length)))) {
    rmSync(new URL(file, dir));
    console.log(`removed ${file}, whose replay is gone`);
  }
} else {
  writeFileSync(new URL(GOLDENS, dir), text(goldens));
}
for (const [name, golden] of Object.entries(goldens)) console.log(`${name}: ${golden.steps} steps, ${golden.mode}, ${golden.deaths} deaths`);
