import { aShoreScenarios } from './a-shore.mjs';
import { bSeaScenarios } from './b-sea.mjs';
import { cVaultScenarios } from './c-vault.mjs';
import { dGillsScenarios } from './d-gills.mjs';
import { eEmberScenarios } from './e-ember.mjs';

const SECTIONS = ['2a-shore', '2b-sea', '2c-vault', '2d-gills', '2e-ember'];

/** Boots `?world=biome-2` at each section's entry lantern and reads back where the run stands. */
async function biome2Entries(session, { outDir, device }) {
  const { page, consoleErrors } = session;
  const entries = [];
  for (const section of SECTIONS) {
    const url = new URL(page.url());
    url.searchParams.set('world', 'biome-2');
    url.searchParams.set('start', `${section}:0`);
    await page.goto(url.href);
    await page.waitForFunction(() => window.__climb !== undefined);
    await page.waitForTimeout(300);
    const got = await page.evaluate(() => {
      const { world, player } = window.__climb.getState();
      const section = world.entities.sections.find((s) => player.pos.y >= s.bottom && player.pos.y < s.top);
      return { height: world.height, section: section?.id, y: player.pos.y, mode: player.mode.kind };
    });
    const screenshot = `${outDir}/${device}-biome-2-${section}.png`;
    await page.screenshot({ path: screenshot });
    entries.push({ section, ...got, screenshot, pass: got.height === 900 && got.section === section && got.mode !== 'dead' });
  }
  return { entries, errors: consoleErrors, screenshot: entries[0].screenshot, pass: entries.every((e) => e.pass) && consoleErrors.length === 0 };
}

/** Every Biome 2 drive scenario, which scripts/drive.mjs adds to its own. */
export const biome2Scenarios = {
  'biome-2-entries': biome2Entries,
  ...aShoreScenarios,
  ...bSeaScenarios,
  ...cVaultScenarios,
  ...dGillsScenarios,
  ...eEmberScenarios,
};
