import { defineConfig } from 'vitest/config';

// `npm test` runs the fast project on every commit. The slow project holds the
// heavy searches (`*.slow.test.ts`) and runs with `npm run test:slow`, which CI
// runs as its own step. Replay goldens stay in the fast project.
// `test:slow` runs a worker per CPU. Vitest's default leaves one CPU free, which ran
// the slow files one at a time on CI's two-CPU runner.
export default defineConfig({
  test: {
    environment: 'node',
    projects: [
      { extends: true, test: { name: 'fast', include: ['src/**/*.test.ts', 'server/**/*.test.ts', 'scripts/**/*.test.mjs'], exclude: ['**/*.slow.test.{ts,mjs}', '**/biome-2/**', '**/biome-3/**', '**/node_modules/**'] } },
      { extends: true, test: { name: 'slow', include: ['src/**/*.slow.test.ts', 'scripts/**/*.slow.test.mjs'], exclude: ['**/biome-2/**', '**/biome-3/**', '**/node_modules/**'], testTimeout: 120000 } },
      { extends: true, test: { name: 'biome-2', include: ['**/biome-2/**/*.test.{ts,mjs}'], exclude: ['**/*.slow.test.{ts,mjs}', '**/node_modules/**'] } },
      { extends: true, test: { name: 'biome-2-slow', include: ['**/biome-2/**/*.slow.test.{ts,mjs}'], exclude: ['**/node_modules/**'], testTimeout: 120000 } },
      // Biome 3 runs its fast and slow tests together, on one CI runner.
      { extends: true, test: { name: 'biome-3', include: ['**/biome-3/**/*.test.{ts,mjs}'], exclude: ['**/node_modules/**'], testTimeout: 120000 } },
    ],
  },
});
