import { join } from 'node:path';
import { runnerImport } from 'vite';

const root = new URL('../..', import.meta.url).pathname;

/** An unknown id that falls back to the default, first, while no world has left a save to boot instead. Then every registered world id with its height and lantern count, read from the registry the game boots from. */
async function registeredWorlds() {
  const { module } = await runnerImport(join(root, 'src/level/worlds.ts'), { root, logLevel: 'error' });
  const registered = Object.keys(module.WORLDS).map((id) => {
    const world = module.loadWorld(id);
    return { id, height: world.height, lanterns: world.entities.lanterns.length };
  });
  return [{ id: 'no-such-world', fallback: module.DEFAULT_WORLD }, ...registered];
}

/** Boots `?world=<id>` for every registered id and an unknown one, and reads back the world the page built. */
async function worldsBoot(session, { outDir, port, device }) {
  const { page, consoleErrors } = session;
  const worlds = await registeredWorlds();
  const byId = Object.fromEntries(worlds.map((w) => [w.id, w]));
  const results = [];
  for (const world of worlds) {
    const errorsBefore = consoleErrors.length;
    await page.goto(`http://localhost:${port}/?world=${world.id}`);
    await page.waitForFunction(() => window.__climb !== undefined);
    await page.waitForTimeout(300);
    const got = await page.evaluate(() => {
      const { world, player } = window.__climb.getState();
      return { height: world.height, lanterns: world.entities.lanterns.length, sections: world.entities.sections.length, mode: player.mode.kind };
    });
    const expected = byId[world.fallback ?? world.id];
    const screenshot = join(outDir, `${device}-world-${world.id}.png`);
    await page.screenshot({ path: screenshot });
    results.push({
      id: world.id,
      ...got,
      screenshot,
      errors: consoleErrors.slice(errorsBefore),
      pass: got.height === expected.height && got.lanterns === expected.lanterns && got.mode !== 'dead' && consoleErrors.length === errorsBefore,
    });
  }
  return { worlds: results, screenshot: results[0]?.screenshot, pass: results.every((r) => r.pass) };
}

export const worldScenarios = { 'worlds-boot': worldsBoot };
