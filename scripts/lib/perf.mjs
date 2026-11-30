const SETTLE_MS = 1500;
const LINES = [/^\d+ fps, gap p50 \d+\.\d p95 \d+\.\d ms$/, /^work p95 \d+\.\d\d ms \(last 5 s\)$/, /^(low|high) \((query|stored|device)\), ratio \d\.\d\d$/];

/** Without ?perf the page has no readout; with it, a three-line readout shows fps, gap and work, the tier and the pixel ratio. */
async function perfReadout(session, { outDir }) {
  const { page } = session;
  const readoutText = () => page.evaluate(() => document.body.querySelector('pre')?.textContent ?? null);
  await page.waitForTimeout(SETTLE_MS);
  const without = await readoutText();

  await page.goto(`${new URL(page.url()).origin}/?perf`);
  await page.waitForFunction(() => window.__climb !== undefined);
  await page.waitForTimeout(SETTLE_MS);
  const text = await readoutText();
  const lines = text?.split('\n') ?? [];
  const state = await page.evaluate(() => {
    const { quality, pixelRatio } = window.__climb.getState();
    return { quality, pixelRatio };
  });
  await page.screenshot({ path: `${outDir}/perf-readout.png`, scale: 'css' });
  const matches = lines.length === LINES.length && LINES.every((line, i) => line.test(lines[i]));
  const agrees = matches && lines[2].startsWith(`${state.quality} (`) && lines[2].endsWith(`ratio ${state.pixelRatio.toFixed(2)}`);
  return { pass: without === null && agrees, without, text, state };
}

export const perfScenarios = { 'perf-readout': perfReadout };
