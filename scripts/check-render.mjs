import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { parseArgs } from './lib/browser.mjs';

const { flags } = parseArgs(process.argv.slice(2), { valueFlags: ['port', 'out'] });
const port = Number(flags.port ?? 5173);
const outDir = flags.out ?? mkdtempSync(join(tmpdir(), 'climb-check-render-'));
const root = new URL('..', import.meta.url).pathname;

// The server runs in this process, so each scenario runs as an async child: a sync one would starve the server.
const server = await createServer({ root, server: { port, strictPort: true }, logLevel: 'error' });
await server.listen();
let failed = 0;
try {
  for (const scenario of ['shaders', 'materials', 'shaders-tower', 'materials-tower', 'shaders-thorns', 'materials-thorns', 'shaders-lanterns', 'materials-lanterns', 'shaders-cracks', 'rock', 'shaders-warm']) {
    // The laptop run gates the half-resolution scenery and its upscale, which a DPR 1 screen never takes.
    const device = scenario === 'shaders-warm' ? 'laptop' : 'desktop';
    const run = spawn(
      process.execPath,
      [join(root, 'scripts/drive.mjs'), scenario, '--port', String(port), '--device', device, '--out', outDir],
      { stdio: ['ignore', 'inherit', 'inherit'] },
    );
    const status = await new Promise((resolve) => run.on('exit', resolve));
    if (status !== 0) failed++;
  }
} finally {
  await server.close();
}
console.log(failed === 0 ? `check-render: pass (${outDir})` : `check-render: ${failed} scenario(s) failed (${outDir})`);
process.exitCode = failed === 0 ? 0 : 1;
