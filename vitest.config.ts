import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// `npm test` runs the fast project on every commit. The slow project holds the
// heavy searches (`*.slow.test.ts`) and runs with `npm run test:slow`, which CI
// runs as its own step. Replay goldens stay in the fast project.
// The server project runs the Pages Function code in the Workers runtime with a local D1 database (`npm run test:server`).
// Its Miniflare options repeat wrangler.jsonc's compatibility date and flags, so change both together.
// CI runs it in the `standings` job, only when the standings code changes.
// `test:slow` runs a worker per CPU. Vitest's default leaves one CPU free, which ran
// the slow files one at a time on CI's two-CPU runner.
export default defineConfig({
  test: {
    environment: 'node',
    projects: [
      { extends: true, test: { name: 'fast', include: ['src/**/*.test.ts', 'server/**/*.test.ts', 'scripts/**/*.test.mjs', 'scripts/**/*.test.ts'], exclude: ['**/*.slow.test.{ts,mjs}', '**/*.workers.test.ts', 'functions/**', '**/biome-2/**', '**/biome-3/**', '**/node_modules/**'] } },
      { extends: true, test: { name: 'slow', include: ['src/**/*.slow.test.ts', 'scripts/**/*.slow.test.mjs'], exclude: ['**/biome-2/**', '**/biome-3/**', '**/node_modules/**'], testTimeout: 120000 } },
      {
        plugins: [cloudflareTest({ miniflare: { compatibilityDate: '2026-12-01', compatibilityFlags: ['nodejs_compat'], d1Databases: ['DB'], bindings: { STANDINGS_PEPPER: 'test-pepper', TEST_MIGRATIONS: await readD1Migrations('migrations') } } })],
        test: { name: 'server', include: ['functions/**/*.test.ts', 'server/**/*.workers.test.ts', 'scripts/standings-admin/**/*.workers.test.ts'] },
      },
      { extends: true, test: { name: 'biome-2', include: ['**/biome-2/**/*.test.{ts,mjs}'], exclude: ['**/*.slow.test.{ts,mjs}', '**/node_modules/**'] } },
      { extends: true, test: { name: 'biome-2-slow', include: ['**/biome-2/**/*.slow.test.{ts,mjs}'], exclude: ['**/node_modules/**'], testTimeout: 120000 } },
      // Biome 3 runs its fast and slow tests together, on one CI runner.
      { extends: true, test: { name: 'biome-3', include: ['**/biome-3/**/*.test.{ts,mjs}'], exclude: ['**/node_modules/**'], testTimeout: 120000 } },
    ],
  },
});
