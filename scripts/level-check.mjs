// Checks every registered world's layout and prints each problem with the chunk, row, and column to fix.
// Exits 1 on any problem. M3-5 exports MAX_LEVEL_TILES from src/render/terrain.ts; until then no height limit applies.
import { runnerImport } from 'vite';

const root = new URL('..', import.meta.url).pathname;
const load = async (path) => (await runnerImport(new URL(`../${path}`, import.meta.url).pathname, { root, logLevel: 'error' })).module;

const [{ WORLDS, loadWorld }, { checkWorld }, terrain] = await Promise.all([
  load('src/level/worlds.ts'),
  load('src/level/check.ts'),
  load('src/render/terrain.ts'),
]);
const maxHeight = terrain.MAX_LEVEL_TILES ?? null;
console.log(maxHeight === null ? 'render limit: none exported yet' : `render limit: ${maxHeight} tiles`);

const PARSE_RUNS = 5;
function parseMs(id) {
  const times = Array.from({ length: PARSE_RUNS }, () => {
    const start = performance.now();
    loadWorld(id);
    return performance.now() - start;
  }).sort((a, b) => a - b);
  return times[Math.floor(PARSE_RUNS / 2)];
}

let failed = 0;
for (const [id, source] of Object.entries(WORLDS)) {
  const problems = checkWorld(source, { maxHeight });
  failed += problems.length;
  const height = problems.length ? '' : `, ${loadWorld(id).height} tiles, parsed in ${parseMs(id).toFixed(2)} ms`;
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${id}${height}`);
  for (const problem of problems) console.log(`  ${id}: ${problem}`);
}
process.exit(failed ? 1 : 0);
