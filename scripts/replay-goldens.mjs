// Writes scripts/replays/goldens.json: the end state of every committed replay, to the bit.
// src/game/replays.test.ts fails when a replay stops ending at its golden.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const GOLDENS = 'goldens.json';
const dir = new URL('./replays/', import.meta.url);
const root = new URL('..', import.meta.url).pathname;

function replayTexts() {
  const names = readdirSync(dir).filter((file) => file.endsWith('.json') && file !== GOLDENS).sort();
  return Object.fromEntries(names.map((file) => [file.slice(0, -'.json'.length), readFileSync(new URL(file, dir), 'utf8')]));
}

const { module } = await runnerImport(new URL('../src/game/replay-golden.ts', import.meta.url).pathname, { root, logLevel: 'error' });
const goldens = Object.fromEntries(Object.entries(replayTexts()).map(([name, json]) => [name, module.goldenOf(json)]));
writeFileSync(new URL(GOLDENS, dir), `${JSON.stringify(goldens, null, 2)}\n`);
for (const [name, golden] of Object.entries(goldens)) console.log(`${name}: ${golden.steps} steps, ${golden.mode}, ${golden.deaths} deaths`);
