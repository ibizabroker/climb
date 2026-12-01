import { defineConfig } from 'vitest/config';

// `npm test` runs the fast project on every commit. The slow project holds the
// heavy searches (`*.slow.test.ts`) and runs with `npm run test:slow`, which CI
// runs as its own step. Replay goldens stay in the fast project.
export default defineConfig({
  test: {
    environment: 'node',
    projects: [
      { extends: true, test: { name: 'fast', include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'], exclude: ['**/*.slow.test.{ts,mjs}', '**/node_modules/**'] } },
      { extends: true, test: { name: 'slow', include: ['src/**/*.slow.test.ts', 'scripts/**/*.slow.test.mjs'], testTimeout: 120000 } },
    ],
  },
});
