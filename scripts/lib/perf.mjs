const SETTLE_MS = 1500;
const LINES = [
  /^last 5 s$/,
  /^\d+ fps, gap p50 \d+\.\d p95 \d+\.\d ms$/,
  /^work p95 \d+\.\d\d ms$/,
  /^(low|high) \((query|menu|device|probe|stored)(, probe: (low|high) next)?\), ratio \d\.\d\d$/,
];
const TIER_LINE = LINES.length - 1;

/** Without ?perf the page has no readout; with it, a four-line readout shows the window, fps, gap and work, the tier with what chose it, and the pixel ratio. The page's own query is kept, so a `?quality=` run reads `(query)` and a fresh context's first load reads `(device)`. */
async function perfReadout(session, { outDir }) {
  const { page } = session;
  const readoutText = () => page.evaluate(() => document.body.querySelector('pre')?.textContent ?? null);
  await page.waitForTimeout(SETTLE_MS);
  const without = await readoutText();

  const url = new URL(page.url());
  url.searchParams.set('perf', '');
  const expectedSource = ['low', 'high'].includes(url.searchParams.get('quality')) ? 'query' : 'device';
  await page.goto(url.href);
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
  const agrees = matches && lines[TIER_LINE].startsWith(`${state.quality} (${expectedSource}`) && lines[TIER_LINE].endsWith(`ratio ${state.pixelRatio.toFixed(2)}`);
  return { pass: without === null && agrees, without, text, state, expectedSource };
}

export const perfScenarios = { 'perf-readout': perfReadout };
