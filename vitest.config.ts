import { defineConfig } from 'vitest/config';

// `npm test` runs the fast project on every commit. The slow project holds the
// heavy searches (`*.slow.test.ts`) and runs with `npm run test:slow`, which CI
// runs as its own step. Replay goldens stay in the fast project.
export default defineConfig({
  test: {
    environment: 'node',
    projects: [
      { extends: true, test: { name: 'fast', include: ['src/**/*.test.ts'], exclude: ['src/**/*.slow.test.ts', '**/node_modules/**'] } },
      { extends: true, test: { name: 'slow', include: ['src/**/*.slow.test.ts'], testTimeout: 120000 } },
    ],
  },
});
