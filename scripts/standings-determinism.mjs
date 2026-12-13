// Replays the whole-run chains of src/standings/fixtures.ts in Node, Chromium and WebKit, and fails unless every
// engine reaches the same verdict and ends on the same run, to the bit. The server verifies in Node and the game
// records in a browser, so a run is only fair when the two agree. `--port <n>` picks the dev server's port.
import { chromium, webkit } from '@playwright/test';
import { createServer } from 'vite';
import { parseArgs } from './lib/browser.mjs';

const { flags } = parseArgs(process.argv.slice(2), { valueFlags: ['port'] });
const port = Number(flags.port ?? 5182);
const root = new URL('..', import.meta.url).pathname;
const FIXTURES = '/src/standings/fixtures.ts';

/** Every chain's verdict, digest and replay time. The same function runs in Node and, serialized, in each page. */
async function replayAll(fixtures) {
  const results = {};
  for (const [name, chain] of Object.entries(fixtures.WHOLE_CHAINS)) {
    const at = performance.now();
    const { verdict, digest } = fixtures.replayDigest(chain());
    results[name] = { verdict, digest, ms: Math.round(performance.now() - at) };
  }
  return results;
}

const server = await createServer({ root, server: { port, strictPort: true }, logLevel: 'error' });
await server.listen();
const engines = {};
try {
  // Node replays before any page loads, so its synchronous replay never stalls the server a page waits on.
  engines.node = await replayAll(await server.ssrLoadModule(FIXTURES));
  const page = `http://localhost:${port}/standings-determinism`;
  for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
    const browser = await engine.launch();
    try {
      const tab = await browser.newPage();
      // A blank page on the dev server's origin, so the module imports are same-origin and the game never boots.
      await tab.route(page, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>determinism</title>' }));
      await tab.goto(page);
      engines[name] = await tab.evaluate(
        async ([source, path]) => (0, eval)(`(${source})`)(await import(path)),
        [replayAll.toString(), FIXTURES],
      );
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}

const key = ({ verdict, digest }) => JSON.stringify({ verdict, digest });
let mismatches = 0;
for (const [chain, expected] of Object.entries(engines.node)) {
  for (const [engine, results] of Object.entries(engines)) {
    const result = results[chain];
    const same = result !== undefined && key(result) === key(expected);
    if (!same) mismatches++;
    const score = result?.verdict.ok ? `${result.verdict.score.splits.join('+')} steps, ${result.verdict.score.deaths} deaths, ${result.verdict.score.collectibles} seeds` : result?.verdict.reason;
    console.log(`${same ? 'same' : 'DIFF'}  ${chain.padEnd(13)} ${engine.padEnd(8)} ${String(result?.ms).padStart(5)} ms  ${result?.digest}  ${score}`);
  }
}
console.log(mismatches === 0 ? 'standings-determinism: every engine agrees' : `standings-determinism: ${mismatches} result(s) differ from Node`);
process.exitCode = mismatches === 0 ? 0 : 1;
