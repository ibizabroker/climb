// The Global Standings admin script, run by hand: see README.md. The commands are TypeScript that shares the game's
// verifier, so Vite loads them in this process, as scripts/standings-determinism.mjs loads the fixtures.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = fileURLToPath(new URL('../..', import.meta.url));
const CHECK_FILE = join(here, 'last-check.json');

const server = await createServer({ root, configFile: false, appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null }, logLevel: 'error' });
let code = 1;
try {
  const { parseEnv, configFrom } = await server.ssrLoadModule('/scripts/standings-admin/config.ts');
  const { createHttpDb } = await server.ssrLoadModule('/scripts/standings-admin/d1-http.ts');
  const { run } = await server.ssrLoadModule('/scripts/standings-admin/cli.ts');
  const files = [join(here, '.env'), join(root, '.env')].filter(existsSync).map((path) => parseEnv(readFileSync(path, 'utf8')));
  const argv = process.argv.slice(2);
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  const io = {
    out: (line) => console.log(line),
    ask: async (question) => /^y(es)?$/i.test((await readline.question(question)).trim()),
  };
  const file = {
    load: () => (existsSync(CHECK_FILE) ? JSON.parse(readFileSync(CHECK_FILE, 'utf8')) : null),
    save: (last) => writeFileSync(CHECK_FILE, `${JSON.stringify(last, null, 2)}\n`),
  };
  try {
    code = await run(argv, () => createHttpDb(configFrom([process.env, ...files])), io, file);
  } finally {
    readline.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
} finally {
  await server.close();
}
process.exit(code);
